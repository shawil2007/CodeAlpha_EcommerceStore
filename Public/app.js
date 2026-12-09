let isRegisterMode = false;
let productsCache = [];
let toastTimer = null;

function getCart() {
  return JSON.parse(localStorage.getItem("cart") || "[]");
}

function saveCart(cart) {
  localStorage.setItem("cart", JSON.stringify(cart));
  updateCartBadge();
}

function getAuth() {
  const token = localStorage.getItem("token");
  const user = JSON.parse(localStorage.getItem("user") || "null");
  return { token, user };
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3000);
}

function updateCartBadge() {
  const count = getCart().reduce((sum, item) => sum + item.quantity, 0);
  const badge = document.getElementById("cart-count");
  if (badge) badge.textContent = count;
}

function renderAuthNav() {
  const el = document.getElementById("auth-nav");
  if (!el) return;
  const { user } = getAuth();
  if (user) {
    const initial = (user.name || "U").trim().charAt(0).toUpperCase();
    el.innerHTML = `<span class="user-chip"><span class="user-avatar">${initial}</span><span>Hi, ${user.name}</span></span>
      <button class="nav-btn" onclick="logout()">Logout</button>`;
  } else {
    el.innerHTML = `<button class="nav-btn nav-btn-accent" onclick="showSection('auth')">Login / Register</button>`;
  }
}

function showSection(name) {
  ["shop", "cart", "orders", "auth"].forEach((s) => {
    const el = document.getElementById(`${s}-section`);
    if (el) el.classList.toggle("hidden", s !== name);
  });
  document.querySelectorAll(".nav-btn[data-section]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.section === name);
  });
  if (name === "cart") renderCart();
  if (name === "orders") loadOrders();
}

function getStockStatus(stock) {
  if (stock <= 0) return { label: "Out of stock", cls: "stock-out" };
  if (stock <= 5) return { label: `Only ${stock} left`, cls: "stock-low" };
  return { label: `${stock} in stock`, cls: "" };
}

async function loadProducts() {
  const grid = document.getElementById("product-grid");
  if (!grid) return;
  const res = await fetch("/api/products");
  productsCache = await res.json();

  grid.innerHTML = productsCache
    .map((p) => {
      const stockInfo = getStockStatus(p.stock);
      return `
      <div class="card">
        <a href="product.html?id=${p.id}" class="card-img-link">
          <div class="card-img-wrap">
            <img src="${p.image}" alt="${p.name}" />
          </div>
        </a>
        <div class="card-body">
          <div class="card-meta">
            <span class="category-pill">${p.category}</span>
            <span class="stock-badge ${stockInfo.cls}">${stockInfo.label}</span>
          </div>
          <a href="product.html?id=${p.id}" class="card-title">${p.name}</a>
          <div class="card-footer">
            <div class="price">$${p.price.toFixed(2)}</div>
            <button class="btn primary btn-block" onclick="addToCart(${p.id}, '${p.name.replace(/'/g, "\\'")}', ${p.price})">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
              </svg>
              <span>Add to Cart</span>
            </button>
          </div>
        </div>
      </div>`;
    })
    .join("");
}

async function loadProductDetail() {
  const container = document.getElementById("product-detail");
  if (!container) return;
  const id = new URLSearchParams(window.location.search).get("id");
  const res = await fetch(`/api/products/${id}`);
  if (!res.ok) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p>Product not found.</p>
        <a href="index.html" class="btn primary">Back to Shop</a>
      </div>`;
    return;
  }
  const p = await res.json();
  const stockInfo = getStockStatus(p.stock);
  container.innerHTML = `
    <div class="detail-media">
      <img src="${p.image}" alt="${p.name}" />
    </div>
    <div class="detail-info">
      <div class="detail-meta-row">
        <span class="category-pill">${p.category}</span>
        <span class="stock-badge ${stockInfo.cls}">${stockInfo.label}</span>
      </div>
      <h1>${p.name}</h1>
      <p class="detail-price">$${p.price.toFixed(2)}</p>
      <p class="detail-desc">${p.description}</p>
      <div class="detail-specs">
        <div class="spec-item">
          <span class="spec-label">Available Stock</span>
          <span class="spec-value">${p.stock} units</span>
        </div>
        <div class="spec-item">
          <span class="spec-label">Shipping</span>
          <span class="spec-value">Free Express</span>
        </div>
      </div>
      <div class="detail-actions">
        <button class="btn primary btn-lg btn-block" onclick="addToCart(${p.id}, '${p.name.replace(/'/g, "\\'")}', ${p.price})">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
          </svg>
          <span>Add to Cart</span>
        </button>
      </div>
    </div>`;
}

function addToCart(productId, name, price) {
  const cart = getCart();
  const existing = cart.find((i) => i.productId === productId);
  if (existing) existing.quantity += 1;
  else cart.push({ productId, name, price, quantity: 1 });
  saveCart(cart);
  showToast(`Added "${name}" to cart.`);
}

function renderCart() {
  const container = document.getElementById("cart-items");
  const totalEl = document.getElementById("cart-total");
  const cart = getCart();

  if (cart.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <p>Your cart is empty.</p>
        <button class="btn primary" onclick="showSection('shop')">Browse Products</button>
      </div>`;
    totalEl.textContent = "0.00";
    return;
  }

  let total = 0;
  container.innerHTML = cart
    .map((item, idx) => {
      const lineTotal = item.price * item.quantity;
      total += lineTotal;
      return `
        <div class="cart-row">
          <div class="cart-item-info">
            <strong>${item.name}</strong>
            <div class="cart-item-price">$${item.price.toFixed(2)} each</div>
          </div>
          <div class="cart-controls">
            <div class="qty-stepper">
              <button class="qty-btn" aria-label="Decrease quantity" onclick="changeQty(${idx}, -1)">-</button>
              <span class="qty-value">${item.quantity}</span>
              <button class="qty-btn" aria-label="Increase quantity" onclick="changeQty(${idx}, 1)">+</button>
            </div>
            <div class="cart-line-total">$${lineTotal.toFixed(2)}</div>
            <button class="btn danger btn-icon-remove" onclick="removeItem(${idx})">Remove</button>
          </div>
        </div>`;
    })
    .join("");
  totalEl.textContent = total.toFixed(2);
}

function changeQty(index, delta) {
  const cart = getCart();
  cart[index].quantity += delta;
  if (cart[index].quantity <= 0) cart.splice(index, 1);
  saveCart(cart);
  renderCart();
}

function removeItem(index) {
  const cart = getCart();
  cart.splice(index, 1);
  saveCart(cart);
  renderCart();
}

async function checkout() {
  const { token } = getAuth();
  if (!token) {
    showToast("Please log in or register to place an order.");
    showSection("auth");
    return;
  }
  const cart = getCart();
  if (cart.length === 0) return showToast("Your cart is empty.");

  const res = await fetch("/api/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ items: cart }),
  });
  const data = await res.json();
  if (!res.ok) return showToast(data.error || "Order failed.");

  saveCart([]);
  showToast(`Order #${data.id} confirmed! Total: $${data.total.toFixed(2)}`);
  loadProducts();
  showSection("orders");
}

async function loadOrders() {
  const list = document.getElementById("orders-list");
  const { token } = getAuth();
  if (!token) {
    list.innerHTML = `
      <div class="empty-state">
        <p>Please log in to view your orders.</p>
        <button class="btn primary" onclick="showSection('auth')">Login / Register</button>
      </div>`;
    return;
  }
  const res = await fetch("/api/orders/my", {
    headers: { Authorization: `Bearer ${token}` },
  });
  const orders = await res.json();
  if (!orders.length) {
    list.innerHTML = `
      <div class="empty-state">
        <p>No orders placed yet.</p>
        <button class="btn primary" onclick="showSection('shop')">Start Shopping</button>
      </div>`;
    return;
  }
  list.innerHTML = orders
    .map(
      (o) => `
      <div class="order-card">
        <div class="order-header">
          <div class="order-id-group">
            <strong>Order #${o.id}</strong>
            <span class="order-status">${o.status}</span>
            <span class="order-date">${o.created_at}</span>
          </div>
          <div class="order-total">$${o.total.toFixed(2)}</div>
        </div>
        <ul class="order-items">
          ${o.items
            .map(
              (i) => `
            <li class="order-item-row">
              <span>${i.name}<span class="order-item-qty">× ${i.quantity}</span></span>
              <span class="order-item-price">$${(i.price * i.quantity).toFixed(2)}</span>
            </li>`
            )
            .join("")}
        </ul>
      </div>`
    )
    .join("");
}

function toggleAuthMode(e) {
  e.preventDefault();
  isRegisterMode = !isRegisterMode;
  document.getElementById("auth-name").classList.toggle("hidden", !isRegisterMode);
  document.getElementById("auth-title").textContent = isRegisterMode ? "Create Account" : "Login";
  document.getElementById("auth-submit").textContent = isRegisterMode ? "Register" : "Login";
  document.getElementById("auth-switch-text").textContent = isRegisterMode
    ? "Already have an account?"
    : "New here?";
  document.getElementById("auth-switch-link").textContent = isRegisterMode
    ? "Login"
    : "Create an account";
}

function logout() {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  renderAuthNav();
  showToast("Logged out.");
  showSection("shop");
}

const authForm = document.getElementById("auth-form");
if (authForm) {
  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      email: document.getElementById("auth-email").value,
      password: document.getElementById("auth-password").value,
    };
    if (isRegisterMode) payload.name = document.getElementById("auth-name").value;

    const endpoint = isRegisterMode ? "/api/auth/register" : "/api/auth/login";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || "Authentication failed.");

    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
    renderAuthNav();
    showToast(`Welcome, ${data.user.name}!`);
    showSection("shop");
  });
}

// Initialize page
updateCartBadge();
renderAuthNav();
loadProducts();
loadProductDetail();
if (window.location.hash === "#cart") showSection("cart");
