import { useState } from 'react';
import { Link } from 'react-router-dom';

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="site-header">
      <div className="container">
        <Link to="/" className="brand" onClick={() => setOpen(false)}>
          <span className="brand-mark">S</span>
          Somo<em>.</em>
        </Link>
        <nav className={`nav ${open ? 'open' : ''}`}>
          <a href="/#platform" onClick={() => setOpen(false)}>Platform</a>
          <Link to="/pathway-finder" onClick={() => setOpen(false)}>Pathway finder</Link>
          <a href="/#pricing" onClick={() => setOpen(false)}>Pricing</a>
          <a href="/#faq" onClick={() => setOpen(false)}>FAQ</a>
          <Link to="/login" onClick={() => setOpen(false)}>Sign in</Link>
          <div className="nav-cta">
            <Link to="/register" className="btn btn-ink btn-sm" onClick={() => setOpen(false)}>
              Get started
            </Link>
          </div>
        </nav>
        <button className="menu-toggle" aria-label="Toggle menu" onClick={() => setOpen((v) => !v)}>
          {open ? '✕' : '☰'}
        </button>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-about">
            <Link to="/" className="brand">
              <span className="brand-mark">S</span>
              Somo<em>.</em>
            </Link>
            <p>
              The school platform for Kenyan schools. CBE and 8-4-4, learners to
              fee receipts, all in one calm place.
            </p>
          </div>
          <div>
            <h4>Product</h4>
            <ul>
              <li><a href="/#platform">Platform</a></li>
              <li><Link to="/pathway-finder">Pathway finder</Link></li>
              <li><a href="/#pricing">Pricing</a></li>
              <li><Link to="/login">Live demo</Link></li>
            </ul>
          </div>
          <div>
            <h4>Schools</h4>
            <ul>
              <li><Link to="/register">Register a school</Link></li>
              <li><Link to="/login">Sign in</Link></li>
              <li><a href="/#faq">Help centre</a></li>
              <li><a href="https://wa.me/254700000000">WhatsApp support</a></li>
            </ul>
          </div>
          <div>
            <h4>Reach us</h4>
            <ul>
              <li><a href="mailto:hello@somo.school">hello@somo.school</a></li>
              <li><a href="tel:+254700000000">+254 700 000 000</a></li>
              <li>Ngong Road, Nairobi</li>
              <li>Mon – Fri, 8 am – 5 pm</li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 Somo School Suite. Built for Kenyan schools.</span>
          <span>Privacy · Terms · Data protection</span>
        </div>
      </div>
    </footer>
  );
}

export function WhatsAppLink({ className = 'btn btn-outline btn-sm', label = 'Chat on WhatsApp' }) {
  return (
    <a className={className} href="https://wa.me/254700000000" target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}
