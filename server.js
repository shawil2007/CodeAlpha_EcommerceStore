const express = require("express");
const path = require("path");
const sqlite3 = require("sqlite3");
const { open } = require("sqlite");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "codealpha_ecommerce_secret";

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

let db;

async function initDB() {
  db = await open({
    filename: path.join(__dirname, "ecommerce.db"),
    driver: sqlite3.Database,
  });

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      price REAL NOT NULL,
      category TEXT NOT NULL,
      image TEXT NOT NULL,
      description TEXT NOT NULL,
      stock INTEGER NOT NULL DEFAULT 10
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      total REAL NOT NULL,
      items_json TEXT NOT NULL,
      status TEXT DEFAULT 'Confirmed',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);

  const count = await db.get("SELECT COUNT(*) as total FROM products");
  if (count.total === 0) {
    const sampleProducts = [
      [
        "Wireless Noise-Canceling Headphones",
        79.99,
        "Electronics",
        "/images/headphones.jpg",
        "Over-ear Bluetooth 5.3 headphones with 30-hour battery life and active noise cancellation.",
        15,
      ],
      [
        "Mechanical Gaming Keyboard",
        64.5,
        "Accessories",
        "/images/keyboard.jpg",
        "Compact 75% mechanical keyboard with hot-swappable tactile switches and customizable RGB backlight.",
        20,
      ],
      [
        "Minimalist Laptop Backpack",
        45.0,
        "Bags",
        "/images/backpack.jpg",
        "Water-resistant commuter backpack with a padded 16-inch laptop compartment and USB pass-through.",
        12,
      ],
      [
        "Smart Fitness Watch",
        99.0,
        "Wearables",
        "/images/watch.jpg",
        "AMOLED fitness tracker with heart-rate monitoring, sleep insights, and 5ATM water resistance.",
        10,
      ],
    ];

    for (const p of sampleProducts) {
      await db.run(
        "INSERT INTO products (name, price, category, image, description, stock) VALUES (?, ?, ?, ?, ?, ?)",
        p
      );
    }
  }

  // Update existing database rows with the local image paths
  const updatedImages = [
    ["/images/headphones.jpg", "Wireless Noise-Canceling Headphones"],
    ["/images/keyboard.jpg", "Mechanical Gaming Keyboard"],
    ["/images/backpack.jpg", "Minimalist Laptop Backpack"],
    ["/images/watch.jpg", "Smart Fitness Watch"],
  ];

  for (const [imagePath, productName] of updatedImages) {
    await db.run("UPDATE products SET image = ? WHERE name = ?", [
      imagePath,
      productName,
    ]);
  }
}

function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Please log in to continue." });
  }
  try {
    req.user = jwt.verify(header.split(" ")[1], JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired session. Log in again." });
  }
}

// --- Auth Routes ---
app.post("/api/auth/register", async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password || password.length < 6) {
    return res.status(400).json({ error: "Name, email, and 6+ char password required." });
  }
  try {
    const hash = await bcrypt.hash(password, 10);
    const result = await db.run(
      "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
      [name.trim(), email.toLowerCase().trim(), hash]
    );
    const token = jwt.sign(
      { id: result.lastID, name: name.trim(), email: email.toLowerCase().trim() },
      JWT_SECRET,
      { expiresIn: "7d" }
    );
    res.status(201).json({ token, user: { id: result.lastID, name: name.trim(), email } });
  } catch (err) {
    if (err.message.includes("UNIQUE")) {
      return res.status(400).json({ error: "An account with this email already exists." });
    }
    res.status(500).json({ error: "Registration failed." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  const user = await db.get("SELECT * FROM users WHERE email = ?", [
    (email || "").toLowerCase().trim(),
  ]);
  if (!user || !(await bcrypt.compare(password || "", user.password_hash))) {
    return res.status(401).json({ error: "Invalid email or password." });
  }
  const token = jwt.sign(
    { id: user.id, name: user.name, email: user.email },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
  res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
});

// --- Product Routes ---
app.get("/api/products", async (req, res) => {
  const products = await db.all("SELECT * FROM products");
  res.json(products);
});

app.get("/api/products/:id", async (req, res) => {
  const product = await db.get("SELECT * FROM products WHERE id = ?", [req.params.id]);
  if (!product) return res.status(404).json({ error: "Product not found." });
  res.json(product);
});

// --- Order Routes ---
app.post("/api/orders", authenticate, async (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "Cart is empty." });
  }

  let total = 0;
  const verifiedItems = [];

  for (const item of items) {
    const product = await db.get("SELECT * FROM products WHERE id = ?", [item.productId]);
    if (!product) return res.status(400).json({ error: `Product #${item.productId} not found.` });
    if (product.stock < item.quantity) {
      return res.status(400).json({ error: `Only ${product.stock} left of ${product.name}.` });
    }
    total += product.price * item.quantity;
    verifiedItems.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      quantity: item.quantity,
    });
  }

  for (const item of verifiedItems) {
    await db.run("UPDATE products SET stock = stock - ? WHERE id = ?", [
      item.quantity,
      item.productId,
    ]);
  }

  const order = await db.run(
    "INSERT INTO orders (user_id, total, items_json) VALUES (?, ?, ?)",
    [req.user.id, Number(total.toFixed(2)), JSON.stringify(verifiedItems)]
  );

  res.status(201).json({
    id: order.lastID,
    total: Number(total.toFixed(2)),
    status: "Confirmed",
    items: verifiedItems,
  });
});

app.get("/api/orders/my", authenticate, async (req, res) => {
  const rows = await db.all(
    "SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC",
    [req.user.id]
  );
  const orders = rows.map((r) => ({ ...r, items: JSON.parse(r.items_json) }));
  res.json(orders);
});

initDB().then(() => {
  app.listen(PORT, () => console.log(`Store running at http://localhost:${PORT}`));
});