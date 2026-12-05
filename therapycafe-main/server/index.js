import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import db from "./db.js";
import { signToken, requireAuth, requireAdmin } from "./auth.js";

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error("Set JWT_SECRET in .env to a random string of at least 32 characters.");
  process.exit(1);
}

const app = express();
const PORT = Number(process.env.PORT || 4000);
const allowedOrigin = process.env.CLIENT_ORIGIN || "http://localhost:5173";

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin: allowedOrigin.split(",").map(s => s.trim()), credentials: false }));
app.use(express.json({ limit: "100kb" }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }));

const safeUser = user => ({ id: user.id, name: user.name, email: user.email, role: user.role });
// Internal account used for customer orders without registration.
const guestEmail = "guest-orders@therapy.local";

let guestUser = db.prepare("SELECT id FROM users WHERE email = ?").get(guestEmail);

if (!guestUser) {
  const guestPassword = bcrypt.hashSync(
    `guest-${Date.now()}-${Math.random()}`,
    10
  );

  const result = db.prepare(
    "INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,'customer')"
  ).run("Guest Customer", guestEmail, guestPassword);

  guestUser = { id: result.lastInsertRowid };
}

const guestUserId = guestUser.id;

app.get("/api/health", (_req, res) => res.json({ ok: true, app: "Therapy Café API" }));

app.post("/api/auth/register", (req, res) => {
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  if (name.length < 2 || name.length > 80) return res.status(400).json({ error: "Enter a name between 2 and 80 characters." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
  if (password.length < 8 || password.length > 72) return res.status(400).json({ error: "Password must be 8–72 characters." });
  try {
    const hash = bcrypt.hashSync(password, 12);
    const result = db.prepare("INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,'customer')").run(name, email, hash);
    const user = db.prepare("SELECT id,name,email,role FROM users WHERE id=?").get(result.lastInsertRowid);
    res.status(201).json({ token: signToken(user), user: safeUser(user) });
  } catch (e) {
    if (String(e.message).includes("UNIQUE")) return res.status(409).json({ error: "An account with this email already exists." });
    res.status(500).json({ error: "Could not create account." });
  }
});

app.post("/api/auth/login", (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const user = db.prepare("SELECT * FROM users WHERE email=?").get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) return res.status(401).json({ error: "Incorrect email or password." });
  res.json({ token: signToken(user), user: safeUser(user) });
});

app.get("/api/me", requireAuth, (req, res) => {
  const user = db.prepare("SELECT id,name,email,role FROM users WHERE id=?").get(req.auth.sub);
  if (!user) return res.status(401).json({ error: "Account not found." });
  res.json({ user });
});

app.get("/api/products", (_req, res) => {
  res.json({ products: db.prepare("SELECT * FROM products WHERE available=1 ORDER BY category,id").all() });
});

app.get("/api/admin/products", requireAuth, requireAdmin, (_req, res) => {
  res.json({ products: db.prepare("SELECT * FROM products ORDER BY category,id").all() });
});

app.post("/api/admin/products", requireAuth, requireAdmin, (req, res) => {
  const { name, category, description = "", price } = req.body;
  const cleanName = String(name || "").trim();
  const cleanCategory = String(category || "").trim();
  const amount = Number(price);
  if (!cleanName || !cleanCategory || !Number.isInteger(amount) || amount < 0 || amount > 100000) return res.status(400).json({ error: "Enter a product name, category and valid price in rupees." });
  const result = db.prepare("INSERT INTO products(name,category,description,price) VALUES(?,?,?,?)").run(cleanName, cleanCategory, String(description).slice(0,300), amount);
  res.status(201).json({ product: db.prepare("SELECT * FROM products WHERE id=?").get(result.lastInsertRowid) });
});

app.put("/api/admin/products/:id", requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { name, category, description = "", price, available = true } = req.body;
  const amount = Number(price);
  if (!Number.isInteger(id) || !String(name || "").trim() || !String(category || "").trim() || !Number.isInteger(amount) || amount < 0) return res.status(400).json({ error: "Invalid product details." });
  const result = db.prepare("UPDATE products SET name=?,category=?,description=?,price=?,available=? WHERE id=?")
    .run(String(name).trim(), String(category).trim(), String(description).slice(0,300), amount, available ? 1 : 0, id);
  if (!result.changes) return res.status(404).json({ error: "Product not found." });
  res.json({ product: db.prepare("SELECT * FROM products WHERE id=?").get(id) });
});

app.delete("/api/admin/products/:id", requireAuth, requireAdmin, (req, res) => {
  const result = db.prepare("UPDATE products SET available=0 WHERE id=?").run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Product not found." });
  res.json({ ok: true });
});

app.post("/api/orders", (req, res) => {
  const { items, orderType, tableNumber = "", paymentMethod, customerName, customerPhone = "", notes = "" } = req.body;
  if (!Array.isArray(items) || items.length < 1 || items.length > 40) return res.status(400).json({ error: "Your cart is empty or has too many items." });
  if (!["dine-in", "takeaway"].includes(orderType)) return res.status(400).json({ error: "Choose dine-in or takeaway." });
  if (!["cash", "upi"].includes(paymentMethod)) return res.status(400).json({ error: "Choose cash or UPI." });
  if (orderType === "dine-in" && !String(tableNumber).trim()) return res.status(400).json({ error: "Enter your table number." });
  if (!String(customerName || "").trim()) return res.status(400).json({ error: "Enter the customer name." });

  const normalized = [];
  for (const item of items) {
    const id = Number(item.productId);
    const quantity = Number(item.quantity);
    if (!Number.isInteger(id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) return res.status(400).json({ error: "Invalid item or quantity." });
    const product = db.prepare("SELECT id,name,price FROM products WHERE id=? AND available=1").get(id);
    if (!product) return res.status(400).json({ error: "One of your selected items is no longer available. Refresh the menu." });
    normalized.push({ ...product, quantity, lineTotal: product.price * quantity });
  }

  const subtotal = normalized.reduce((sum, item) => sum + item.lineTotal, 0);
  const parcelCharge = orderType === "takeaway" ? 5 : 0;
  const total = subtotal + parcelCharge;
  const create = db.transaction(() => {
    const result = db.prepare(`INSERT INTO orders
      (user_id,order_type,table_number,subtotal,parcel_charge,total,payment_method,payment_status,status,customer_name,customer_phone,notes)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(guestUserId, orderType, String(tableNumber).slice(0,20), subtotal, parcelCharge, total, paymentMethod,
        paymentMethod === "cash" ? "pending" : "awaiting-upi", "received",
        String(customerName).trim().slice(0,80), String(customerPhone).slice(0,20), String(notes).slice(0,300));
    const orderId = result.lastInsertRowid;
    const insertItem = db.prepare("INSERT INTO order_items(order_id,product_id,product_name,unit_price,quantity,line_total) VALUES(?,?,?,?,?,?)");
    normalized.forEach(item => insertItem.run(orderId, item.id, item.name, item.price, item.quantity, item.lineTotal));
    return orderId;
  });
  const orderId = create();
  res.status(201).json({ order: getOrder(orderId) });
});

function getOrder(id) {
 const order = db.prepare(`
  SELECT o.*, u.email AS customer_email
  FROM orders o
  LEFT JOIN users u ON u.id = o.user_id
  WHERE o.id = ?
`).get(id);
  if (!order) return null;
  order.items = db.prepare("SELECT product_name,unit_price,quantity,line_total FROM order_items WHERE order_id=?").all(id);
  return order;
}

app.get("/api/orders/mine", requireAuth, (req, res) => {
  const orders = db.prepare("SELECT * FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 100").all(req.auth.sub)
    .map(o => ({ ...o, items: db.prepare("SELECT product_name,unit_price,quantity,line_total FROM order_items WHERE order_id=?").all(o.id) }));
  res.json({ orders });
});

app.get("/api/admin/orders", requireAuth, requireAdmin, (_req, res) => {
  const orders = db.prepare(`
  SELECT o.*, u.email AS customer_email
  FROM orders o
  LEFT JOIN users u ON u.id = o.user_id
  ORDER BY o.id DESC
  LIMIT 300
`).all()
    .map(o => ({ ...o, items: db.prepare("SELECT product_name,unit_price,quantity,line_total FROM order_items WHERE order_id=?").all(o.id) }));
  res.json({ orders });
});

app.patch("/api/admin/orders/:id", requireAuth, requireAdmin, (req, res) => {
  const allowed = ["received", "preparing", "ready", "completed", "cancelled"];
  const status = String(req.body.status || "");
  if (!allowed.includes(status)) return res.status(400).json({ error: "Invalid order status." });
  const result = db.prepare("UPDATE orders SET status=? WHERE id=?").run(status, Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Order not found." });
  res.json({ order: getOrder(Number(req.params.id)) });
});

app.patch("/api/admin/orders/:id/payment", requireAuth, requireAdmin, (req, res) => {
  const paymentStatus = String(req.body.paymentStatus || "");
  if (!["pending", "paid", "awaiting-upi", "failed"].includes(paymentStatus)) return res.status(400).json({ error: "Invalid payment status." });
  const result = db.prepare("UPDATE orders SET payment_status=? WHERE id=?").run(paymentStatus, Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Order not found." });
  res.json({ order: getOrder(Number(req.params.id)) });
});

app.get("/api/admin/summary", requireAuth, requireAdmin, (_req, res) => {
  const today = db.prepare("SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS revenue FROM orders WHERE date(created_at)=date('now','localtime') AND status!='cancelled'").get();
  const all = db.prepare("SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS revenue FROM orders WHERE status!='cancelled'").get();
  const pending = db.prepare("SELECT COUNT(*) AS n FROM orders WHERE status IN ('received','preparing')").get().n;
  res.json({ today, all, pending });
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, "../client/dist");
app.use(express.static(clientDist));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(clientDist, "index.html"), err => { if (err) res.status(404).send("Build the client first."); });
});

app.listen(PORT, () => console.log(`Therapy Café API running at http://localhost:${PORT}`));
