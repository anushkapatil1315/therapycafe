import React, { useEffect, useMemo, useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { ShoppingBag, Coffee, LogOut, LayoutDashboard, ClipboardList, Plus, Minus, Trash2, Utensils, Package, CheckCircle2, Clock, Menu as MenuIcon, X } from "lucide-react";
import { api, saveSession, getUser, clearSession, money } from "./api";

function App() {
  const [user, setUser] = useState(getUser());
  const logout = () => { clearSession(); setUser(null); };
  const onLogin = data => { saveSession(data); setUser(data.user); };
  return <div className="app-shell">
    <header className="topbar"><Link to="/" className="brand"><span className="brand-mark"><Coffee size={22}/></span><span>therapy<small>CAFÉ & KITCHEN</small></span></Link>
      <nav>
  {user?.role === "admin" ? (
    <>
      <span className="hello">Hi, {user.name.split(" ")[0]}</span>
      <Link to="/admin">Admin Dashboard</Link>
      <button className="nav-logout" onClick={logout}>
        <LogOut size={16}/> Logout
      </button>
    </>
  ) : (
    <Link to="/login">Admin Login</Link>
  )}
</nav>
</header>
    <Routes>
      <Route path="/" element={<Shop user={user}/>} />
      <Route path="/login" element={user ? <Navigate to={user.role === "admin" ? "/admin" : "/"}/> : <Auth mode="login" onLogin={onLogin}/>} />
      <Route path="/my-orders" element={<Protected user={user}><MyOrders/></Protected>} />
      <Route path="/admin" element={<Protected user={user} admin><Admin/></Protected>} />
      <Route path="*" element={<Navigate to="/"/>}/>
    </Routes>
    <footer>© {new Date().getFullYear()} Therapy Café <span>Fresh bites. Happy moments.</span></footer>
  </div>;
}

function Protected({ user, admin = false, children }) {
  if (!user) return <Navigate to="/login"/>;
  if (admin && user.role !== "admin") return <Navigate to="/"/>;
  return children;
}

function Auth({ mode, onLogin }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const nav = useNavigate();
  const update = e => setForm({ ...form, [e.target.name]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const data = await api(`/auth/${mode === "login" ? "login" : "register"}`, { method: "POST", body: JSON.stringify(form) });
      onLogin(data); nav(data.user.role === "admin" ? "/admin" : "/");
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <main className="auth-wrap"><div className="auth-card"><div className="eyebrow">WELCOME TO THERAPY</div><h1>{mode === "login" ? "Good to see you." : "Create your account."}</h1><p className="muted">{mode === "login" ? "Sign in to manage your café." : "Sign up and make your next bite easy."}</p>
    <form onSubmit={submit}>{mode === "register" && <label>Full name<input name="name" value={form.name} onChange={update} required minLength="2" autoComplete="name"/></label>}<label>Email address<input name="email" type="email" value={form.email} onChange={update} required autoComplete="email"/></label><label>Password<input name="password" type="password" value={form.password} onChange={update} required minLength="8" autoComplete={mode === "login" ? "current-password" : "new-password"}/></label>{error && <div className="error">{error}</div>}<button className="primary full" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}</button></form>
    <p className="switch-auth">Admin access only. Customers can order without signing in.</p></div></main>;
}

function Shop({ user }) {
  const [products, setProducts] = useState([]); const [cart, setCart] = useState({});
  const [category, setCategory] = useState("All"); const [notice, setNotice] = useState("");
  const [checkout, setCheckout] = useState(false);
  const [details, setDetails] = useState({ orderType: "takeaway", tableNumber: "", paymentMethod: "cash", customerName: user?.name || "", customerPhone: "", notes: "" });
  const [busy, setBusy] = useState(false);
  async function load() { try { const d = await api("/products"); setProducts(d.products); } catch (e) { setNotice(e.message); } }
  useEffect(() => { load(); }, []);
  useEffect(() => { setDetails(d => ({ ...d, customerName: user?.name || d.customerName })); }, [user]);
  const categories = ["All", ...new Set(products.map(p => p.category))];
  const visible = category === "All" ? products : products.filter(p => p.category === category);
  const entries = Object.entries(cart).map(([id, qty]) => ({ product: products.find(p => p.id === Number(id)), qty })).filter(x => x.product);
  const subtotal = entries.reduce((s, x) => s + x.product.price * x.qty, 0);
  const parcel = details.orderType === "takeaway" && entries.length ? 5 : 0;
  const total = subtotal + parcel;
  const setQty = (id, delta) => setCart(c => { const n = (c[id] || 0) + delta; const next = { ...c }; if (n <= 0) delete next[id]; else next[id] = Math.min(50, n); return next; });
  async function placeOrder(e) {
    e.preventDefault();
    setBusy(true); setNotice("");
    try {
      const d = await api("/orders", { method: "POST", body: JSON.stringify({ ...details, items: entries.map(x => ({ productId: x.product.id, quantity: x.qty })) }) });
      setCart({}); setCheckout(false); setNotice(`Order #${d.order.id} placed successfully. Total: ${money(d.order.total)}.`); 
    } catch (e) { setNotice(e.message); } finally { setBusy(false); }
  }
  return <main className="page">
    <section className="hero"><div><div className="eyebrow light">GOOD FOOD. GOOD MOOD.</div><h1>A little comfort<br/><em>in every bite.</em></h1><p>Freshly made favourites, ready when you are.</p><a href="#menu" className="hero-btn">Explore the menu <span>↗</span></a></div><div className="hero-art"><div className="hero-circle"><span>THERAPY</span><strong>FRIES<br/> & MORE</strong><small>MADE FRESH</small></div><div className="hero-spark">✳</div></div></section>
    <div className="section-head" id="menu"><div><div className="eyebrow">MADE FOR YOUR CRAVINGS</div><h2>Explore our menu</h2></div><div className="menu-note"><span className="dot"/> Freshly prepared</div></div>
    {notice && <div className="notice">{notice}</div>}
    <div className="category-row">{categories.map(c => <button key={c} className={category === c ? "category active" : "category"} onClick={() => setCategory(c)}>{c}</button>)}</div>
    <div className="shop-layout"><section className="product-grid">{visible.map(p => <article className="product-card" key={p.id}><div className={`food-art food-${p.category.toLowerCase().replaceAll(" ","-")}`}><span>{p.category === "Fries" ? "🍟" : p.category === "Chicken Nuggets" ? "🍗" : "🍟"}</span><small>THERAPY FAVOURITE</small></div><div className="product-info"><div className="product-category">{p.category}</div><h3>{p.name}</h3><p>{p.description}</p><div className="product-bottom"><strong>{money(p.price)}</strong><button className="add-btn" onClick={() => setQty(p.id,1)}><Plus size={16}/> Add</button></div></div></article>)}</section>
      <aside className="cart-card"><div className="cart-title"><div><div className="eyebrow">YOUR SELECTION</div><h3>Your order <span className="count">{entries.reduce((s,x)=>s+x.qty,0)}</span></h3></div><ShoppingBag size={21}/></div>{entries.length === 0 ? <div className="empty-cart"><span>🛍️</span><strong>Your cart is waiting</strong><p>Add something delicious from the menu.</p></div> : <><div className="cart-items">{entries.map(({product,qty})=><div className="cart-line" key={product.id}><div className="cart-emoji">🍟</div><div className="cart-desc"><strong>{product.name}</strong><small>{money(product.price)} each</small><div className="qty"><button onClick={()=>setQty(product.id,-1)}><Minus size={12}/></button><span>{qty}</span><button onClick={()=>setQty(product.id,1)}><Plus size={12}/></button></div></div><strong>{money(product.price*qty)}</strong></div>)}</div><div className="totals"><div><span>Subtotal</span><strong>{money(subtotal)}</strong></div><div><span>Parcel charge {details.orderType === "takeaway" ? "(takeaway)" : ""}</span><strong>{money(parcel)}</strong></div><div className="grand-total"><span>Total</span><strong>{money(total)}</strong></div></div><button className="primary full" onClick={()=>setCheckout(true)}>Continue to checkout <span>→</span></button></>}</aside></div>
    </main>
  {checkout && <div className="modal-backdrop" onClick={()=>setCheckout(false)}><div className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><div className="eyebrow">ALMOST THERE</div><h2>Checkout</h2></div><button className="icon-btn" onClick={()=>setCheckout(false)}><X/></button></div><form onSubmit={placeOrder}><label>Your name<input value={details.customerName} onChange={e=>setDetails({...details,customerName:e.target.value})} required/></label><label>Phone number<input
  value={details.customerPhone}
  onChange={e => setDetails({...details, customerPhone:e.target.value})}
  inputMode="tel"
  placeholder="Enter mobile number"
  required
/></label><label>Order type<select value={details.orderType} onChange={e=>setDetails({...details,orderType:e.target.value})}><option value="takeaway">Takeaway (+ ₹5 parcel charge)</option><option value="dine-in">Dine-in</option></select></label>{details.orderType === "dine-in" && <label>Table number<input value={details.tableNumber} onChange={e=>setDetails({...details,tableNumber:e.target.value})} required placeholder="e.g. 04"/></label>}<label>Payment method<select value={details.paymentMethod} onChange={e=>setDetails({...details,paymentMethod:e.target.value})}><option value="cash">Cash at counter</option><option value="upi">UPI (pay at counter)</option></select></label><label>Order notes<textarea value={details.notes} onChange={e=>setDetails({...details,notes:e.target.value})} placeholder="Any special instructions?" rows="2"/></label><div className="checkout-total"><span>Amount to pay</span><strong>{money(total)}</strong></div>
</form></div></div>}}
  <button type="button"
  className="primary full"
  onClick={() => {
    console.log("Checkout button clicked");
    setCheckout(true);
  }}
>
  Continue to checkout <span>→</span>
</button>


function MyOrders() {
  const [orders,setOrders] = useState([]); const [error,setError] = useState("");
  useEffect(()=>{api("/orders/mine").then(d=>setOrders(d.orders)).catch(e=>setError(e.message));},[]);
  return <main className="admin-page"><div className="admin-heading"><div><div className="eyebrow">YOUR ACTIVITY</div><h1>My orders</h1></div><Link className="outline-btn" to="/">Order more</Link></div>{error && <div className="error">{error}</div>}{orders.length===0 ? <div className="empty-state">No orders yet. Your next favourite is waiting.</div> : <div className="orders-list">{orders.map(o=><OrderCard key={o.id} order={o}/>)}</div>}</main>;
}

function OrderCard({order,admin=false,onStatus,onPayment}) {
  return <article className="order-card"><div className="order-top"><div><strong>Order #{order.id}</strong><small>{new Date(order.created_at.replace(" ","T")+"Z").toLocaleString()}</small></div><span className={`status status-${order.status}`}>{order.status}</span></div>{admin && <p className="order-customer">{order.customer_name} · {order.customer_phone || "No phone number"} · {order.order_type}{order.table_number ? ` · Table ${order.table_number}` : ""}</p>}<div className="order-items">{order.items?.map((it,i)=><div key={i}><span>{it.quantity} × {it.product_name}</span><strong>{money(it.line_total)}</strong></div>)}</div><div className="order-bottom"><span>{order.payment_method.toUpperCase()} · {order.payment_status}</span><strong>{money(order.total)}</strong></div>{admin && <div className="admin-order-actions"><label>Status<select value={order.status} onChange={e=>onStatus(order.id,e.target.value)}><option value="received">Received</option><option value="preparing">Preparing</option><option value="ready">Ready</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label><label>Payment<select value={order.payment_status} onChange={e=>onPayment(order.id,e.target.value)}><option value="pending">Pending</option><option value="awaiting-upi">Awaiting UPI</option><option value="paid">Paid</option><option value="failed">Failed</option></select></label></div>}</article>;
}

function Admin() {
  const [tab,setTab]=useState("overview"); const [summary,setSummary]=useState(null); const [orders,setOrders]=useState([]); const [products,setProducts]=useState([]); const [error,setError]=useState(""); const [editing,setEditing]=useState(null);
  async function refresh() { try { const [s,o,p]=await Promise.all([api("/admin/summary"),api("/admin/orders"),api("/admin/products")]);setSummary(s);setOrders(o.orders);setProducts(p.products);setError(""); } catch(e){setError(e.message);} }
  useEffect(()=>{refresh();},[]);
  async function status(id,value){try{await api(`/admin/orders/${id}`,{method:"PATCH",body:JSON.stringify({status:value})});refresh();}catch(e){setError(e.message);}}
  async function payment(id,value){try{await api(`/admin/orders/${id}/payment`,{method:"PATCH",body:JSON.stringify({paymentStatus:value})});refresh();}catch(e){setError(e.message);}}
  async function saveProduct(e){e.preventDefault();try{const body={...editing,price:Number(editing.price)};if(editing.id) await api(`/admin/products/${editing.id}`,{method:"PUT",body:JSON.stringify(body)});else await api("/admin/products",{method:"POST",body:JSON.stringify(body)});setEditing(null);refresh();}catch(e){setError(e.message);}}
  async function hideProduct(id){if(!confirm("Hide this product from the customer menu?"))return;try{await api(`/admin/products/${id}`,{method:"DELETE"});refresh();}catch(e){setError(e.message);}}
  return <main className="admin-page"><div className="admin-heading"><div><div className="eyebrow">THERAPY CAFÉ CONTROL ROOM</div><h1>Admin dashboard</h1></div><button className="outline-btn" onClick={refresh}>↻ Refresh</button></div>
    <div className="admin-tabs"><button className={tab==="overview"?"selected":""} onClick={()=>setTab("overview")}><LayoutDashboard size={16}/> Overview</button><button className={tab==="orders"?"selected":""} onClick={()=>setTab("orders")}><ClipboardList size={16}/> Orders</button><button className={tab==="menu"?"selected":""} onClick={()=>setTab("menu")}><Utensils size={16}/> Menu</button></div>
    {error && <div className="error">{error}</div>}
    {tab==="overview" && <>{summary && <div className="stats-grid"><Stat title="Today's orders" value={summary.today.orders}/><Stat title="Today's sales" value={money(summary.today.revenue)}/><Stat title="All-time sales" value={money(summary.all.revenue)}/><Stat title="Orders to prepare" value={summary.pending}/></div>}<div className="admin-section-title"><h2>Recent orders</h2><button className="text-btn" onClick={()=>setTab("orders")}>View all →</button></div><div className="orders-list">{orders.slice(0,5).map(o=><OrderCard key={o.id} order={o} admin onStatus={status} onPayment={payment}/>)}</div></>}
    {tab==="orders" && <><div className="admin-section-title"><h2>All orders</h2><span className="muted">{orders.length} recent orders</span></div><div className="orders-list">{orders.map(o=><OrderCard key={o.id} order={o} admin onStatus={status} onPayment={payment}/>)}</div></>}
    {tab==="menu" && <><div className="admin-section-title"><h2>Menu management</h2><button className="primary small" onClick={()=>setEditing({name:"",category:"Fries",description:"",price:""})}><Plus size={15}/> Add item</button></div>{editing && <form className="edit-product" onSubmit={saveProduct}><h3>{editing.id?"Edit item":"New menu item"}</h3><div className="edit-grid"><label>Item name<input value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})} required/></label><label>Category<input value={editing.category} onChange={e=>setEditing({...editing,category:e.target.value})} required/></label><label>Price (₹)<input type="number" min="0" value={editing.price} onChange={e=>setEditing({...editing,price:e.target.value})} required/></label><label>Description<input value={editing.description||""} onChange={e=>setEditing({...editing,description:e.target.value})}/></label></div><div className="form-actions"><button className="primary small">Save item</button><button type="button" className="outline-btn" onClick={()=>setEditing(null)}>Cancel</button></div></form>}<div className="menu-admin-list">{products.map(p=><div className="menu-admin-row" key={p.id}><div><strong>{p.name}</strong><small>{p.category} · {p.available?"Available":"Hidden"}</small></div><b>{money(p.price)}</b><button className="outline-btn tiny" onClick={()=>setEditing({...p,price:String(p.price)})}>Edit</button><button className="danger-btn" onClick={()=>hideProduct(p.id)}>Hide</button></div>)}</div></>}
  </main>;
}
function Stat({title,value}){return <div className="stat-card"><span>{title}</span><strong>{value}</strong></div>}

export default App;
