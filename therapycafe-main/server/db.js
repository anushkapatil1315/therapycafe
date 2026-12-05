import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, "data");
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, "therapy.sqlite"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('admin','customer')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT DEFAULT '',
  price INTEGER NOT NULL CHECK(price >= 0),
  available INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  order_type TEXT NOT NULL CHECK(order_type IN ('dine-in','takeaway')),
  table_number TEXT DEFAULT '',
  subtotal INTEGER NOT NULL,
  parcel_charge INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  payment_method TEXT NOT NULL CHECK(payment_method IN ('cash','upi')),
  payment_status TEXT NOT NULL DEFAULT 'pending',
  status TEXT NOT NULL DEFAULT 'received',
  customer_name TEXT NOT NULL,
  customer_phone TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER,
  product_name TEXT NOT NULL,
  unit_price INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  line_total INTEGER NOT NULL
);
`);

const seedProducts = [
  ["Fries with Loaded Chicken", "Loaded Chicken Fries", "Loaded chicken fries", 89],
  ["Peri Peri Fries with Loaded Chicken", "Loaded Chicken Fries", "Loaded chicken fries with peri peri seasoning", 99],
  ["Cheesy Fries with Loaded Chicken", "Loaded Chicken Fries", "Loaded chicken fries with cheese", 109],
  ["Cheesy Peri Peri Fries with Loaded Chicken", "Loaded Chicken Fries", "Loaded chicken fries with cheese and peri peri", 129],
  ["Salted Fries", "Fries", "Classic salted fries", 59],
  ["Peri Peri Fries", "Fries", "Fries with peri peri seasoning", 69],
  ["Cheesy Peri Peri Fries", "Fries", "Fries with cheese and peri peri", 79],
  ["Chicken Nuggets", "Chicken Nuggets", "Crispy chicken nuggets", 79],
  ["Peri Peri Chicken Nuggets", "Chicken Nuggets", "Chicken nuggets with peri peri seasoning", 89],
  ["Cheesy Nuggets", "Chicken Nuggets", "Chicken nuggets with cheese", 99]
];

const count = db.prepare("SELECT COUNT(*) AS n FROM products").get().n;
if (count === 0) {
  const insert = db.prepare("INSERT INTO products (name, category, description, price) VALUES (?, ?, ?, ?)");
  const seed = db.transaction(() => seedProducts.forEach(p => insert.run(...p)));
  seed();
}

const adminEmail = (process.env.ADMIN_EMAIL || "admin@therapy.cafe").trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || "ChangeThisAdminPassword123!";
const existingAdmin = db.prepare("SELECT id FROM users WHERE email = ?").get(adminEmail);
if (!existingAdmin) {
  const hash = bcrypt.hashSync(adminPassword, 12);
  db.prepare("INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,'admin')")
    .run(process.env.ADMIN_NAME || "Therapy Owner", adminEmail, hash);
} else {
  const hash = bcrypt.hashSync(adminPassword, 12);
  db.prepare("UPDATE users SET password_hash = ? WHERE email = ?")
    .run(hash, adminEmail);
}

export default db;
