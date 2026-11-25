import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import BookCard from "../components/BookCard";
import Navbar from "../components/Navbar";
import api from "../services/api";
import "./Dashboard.css";
import "./Wishlist.css";

const Wishlist = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyBookId, setBusyBookId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const handleUnauthorized = useCallback(() => {
    window.localStorage.removeItem("bookswapToken");
    window.localStorage.removeItem("bookswapUser");
    navigate("/login", {
      replace: true,
      state: { message: "Please log in to view your wishlist." },
    });
  }, [navigate]);

  const loadWishlist = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await api.get("/wishlist");
      setItems(response.data.wishlist || []);
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        handleUnauthorized();
        return;
      }
      setError(requestError.response?.data?.message || "Unable to load your wishlist.");
    } finally {
      setIsLoading(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    if (!window.localStorage.getItem("bookswapToken")) {
      navigate("/login", { replace: true });
      return undefined;
    }

    let active = true;
    api.get("/wishlist")
      .then((response) => {
        if (active) setItems(response.data.wishlist || []);
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.response?.status === 401) {
          handleUnauthorized();
          return;
        }
        setError(requestError.response?.data?.message || "Unable to load your wishlist.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [handleUnauthorized, navigate]);

  const handleRemove = async (book) => {
    const bookId = book._id || book.id;
    if (!bookId || busyBookId) return;

    setBusyBookId(bookId);
    setError("");
    setNotice("");

    try {
      const response = await api.delete(`/wishlist/${bookId}`);
      setItems((current) => current.filter((item) => (item.book?._id || item.book?.id) !== bookId));
      setNotice(response.data?.message || "Book removed from your wishlist.");
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        handleUnauthorized();
        return;
      }
      if (requestError.response?.status === 404) {
        setItems((current) => current.filter((item) => (item.book?._id || item.book?.id) !== bookId));
      }
      setError(requestError.response?.data?.message || "Unable to update your wishlist.");
    } finally {
      setBusyBookId("");
    }
  };

  return (
    <div className="wishlist-page">
      <Navbar />
      <main className="wishlist-shell">
        <header className="wishlist-heading">
          <div>
            <span className="dashboard-kicker">YOUR BOOKSWAP SPACE</span>
            <h1>Saved Wishlist</h1>
            <p>Books you have saved to revisit or request later.</p>
          </div>
          <div className="wishlist-heading-actions">
            {!isLoading && !error && (
              <span className="wishlist-count">
                {items.length} {items.length === 1 ? "saved book" : "saved books"}
              </span>
            )}
            <Link className="dashboard-secondary-action" to="/#books">Browse books</Link>
          </div>
        </header>

        {error && <p className="wishlist-alert wishlist-alert-error" role="alert">{error}</p>}
        {notice && <p className="wishlist-alert wishlist-alert-success" role="status">{notice}</p>}

        {isLoading ? (
          <div className="wishlist-state" role="status">Loading your wishlist…</div>
        ) : error && items.length === 0 ? (
          <div className="wishlist-state">
            <p>Your wishlist could not be loaded right now.</p>
            <button type="button" className="wishlist-retry-button" onClick={loadWishlist}>
              Try again
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="wishlist-state">
            <span aria-hidden="true">♡</span>
            <h2>Your wishlist is empty</h2>
            <p>Save books from the collection to keep track of titles you want to read next.</p>
            <Link className="dashboard-primary-action" to="/#books">Explore available books</Link>
          </div>
        ) : (
          <section className="wishlist-grid" aria-label="Saved wishlist books">
            {items.map((item) => {
              const book = item.book;
              const bookId = book._id || book.id;
              return (
                <BookCard
                  key={item.id || bookId}
                  book={book}
                  isWishlisted
                  isWishlistBusy={busyBookId === bookId}
                  onWishlistToggle={() => handleRemove(book)}
                />
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
};

export default Wishlist;
