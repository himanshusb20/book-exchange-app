import { useNavigate } from "react-router-dom";
import "./Navbar.css";

const Navbar = ()=>{
    const navigate = useNavigate();

    return (
        <nav className="editorial-navbar" aria-label="Main navigation">
            <a className="editorial-navbar-brand" href="/" aria-label="BookSwap home">
                <span className="editorial-brand-mark" aria-hidden="true">b.</span>
                <span>BookSwap</span>
            </a>

            <div className="editorial-navbar-links">
                <a href="#books" className="editorial-navbar-link">
                Browse Books
                </a>

                <a href="#" className="editorial-navbar-link">
                Sell a Book
                </a>

                <button
                    onClick={() => navigate("/login")}
                    className="editorial-navbar-action"
                >
                Login / Sign Up <span aria-hidden="true">↗</span>
                </button>
            </div>
        </nav>
  )
}

export default Navbar