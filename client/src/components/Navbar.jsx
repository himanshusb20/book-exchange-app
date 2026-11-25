import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import api from "../services/api";
import "./Navbar.css";

const Navbar = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [isAuthenticated, setIsAuthenticated] = useState(Boolean(window.localStorage.getItem("bookswapToken")));
    const [unreadCount, setUnreadCount] = useState(0);

    useEffect(() => {
        const token = window.localStorage.getItem("bookswapToken");
        if (!token) return;
        api.get("/notifications/unread-count")
            .then((response) => setUnreadCount(response.data.unreadCount || 0))
            .catch(() => setUnreadCount(0));
    }, [location.pathname]);

    const handleLogout = () => {
        window.localStorage.removeItem("bookswapToken");
        window.localStorage.removeItem("bookswapUser");
        setIsAuthenticated(false);
        setUnreadCount(0);
        navigate("/");
    };

    return (
        <nav className="editorial-navbar" aria-label="Main navigation">
            <Link className="editorial-navbar-brand" to="/" aria-label="BookSwap home">
                <span className="editorial-brand-mark" aria-hidden="true">b.</span>
                <span>BookSwap</span>
            </Link>

            <div className="editorial-navbar-links">
                <Link to="/#books" className="editorial-navbar-link">Browse Books</Link>
                <Link to={isAuthenticated ? "/books/new" : "/login"} className="editorial-navbar-link">Sell a Book</Link>
                {isAuthenticated ? (
                    <>
                        <Link to="/dashboard" className="editorial-navbar-link editorial-dashboard-link">
                            Dashboard{unreadCount > 0 && <span className="editorial-unread-count">{unreadCount > 99 ? "99+" : unreadCount}</span>}
                        </Link>
                        <Link to="/wishlist" className="editorial-navbar-link">Wishlist</Link>
                        <Link to="/profile" className="editorial-navbar-link">Profile</Link>
                        <Link to="/transactions" className="editorial-navbar-link">Transactions</Link>
                        <button onClick={handleLogout} className="editorial-navbar-action">Log out</button>
                    </>
                ) : (
                    <button onClick={() => navigate("/login")} className="editorial-navbar-action">
                        Login / Sign Up <span aria-hidden="true">↗</span>
                    </button>
                )}
            </div>
        </nav>
  )
}

export default Navbar