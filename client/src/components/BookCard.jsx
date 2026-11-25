import { useState } from "react";
import { Link } from "react-router-dom";
import { getAssetUrl } from "../services/api";
import "./BookCard.css";

const BookCard = ({ book, isWishlisted = false, isWishlistBusy = false, onWishlistToggle }) => {
  const [imageFailed, setImageFailed] = useState(false);
  const condition = book.condition || "Condition not listed";
  const conditionClass = condition.toLowerCase().replaceAll(" ", "-");
  const bookId = book._id || book.id;
  const availability = book.status || "Available";
  const availabilityClass = availability.toLowerCase();
  const hasImage = Boolean(book.image) && !imageFailed;

  return (
    <article className="book-card">
      <Link
        className="book-card-cover-link"
        to={`/books/${bookId}`}
        aria-label={`View details for ${book.title}`}
      >
        <div className={`book-cover-wrap ${!hasImage ? "has-cover-fallback" : ""}`}>
          {hasImage ? (
            <img
              className="book-cover"
              src={getAssetUrl(book.image)}
              alt={`${book.title} book cover`}
              loading="lazy"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div className="book-cover-fallback" role="img" aria-label={`No cover image available for ${book.title}`}>
              <span className="fallback-cover-mark" aria-hidden="true">✦</span>
              <span className="fallback-cover-title">{book.title}</span>
              <span className="fallback-cover-author">{book.author}</span>
              <span className="fallback-cover-brand">BOOKSWAP EDITION</span>
            </div>
          )}
          <span className={`book-condition book-condition-${conditionClass}`}>
            {condition}
          </span>
          <span className={`book-availability book-availability-${availabilityClass}`}>
            {availability}
          </span>
        </div>
      </Link>

      <div className="book-card-content">
        <div className="book-card-meta-row">
          <span className="book-category">{book.category}</span>
          {onWishlistToggle && (
            <button
              type="button"
              className={`book-wishlist-button ${isWishlisted ? "is-wishlisted" : ""}`}
              onClick={() => onWishlistToggle(book)}
              disabled={isWishlistBusy}
              aria-pressed={isWishlisted}
              aria-label={isWishlisted ? `Remove ${book.title} from wishlist` : `Save ${book.title} to wishlist`}
            >
              <span aria-hidden="true">{isWishlisted ? "♥" : "♡"}</span>
              <span>{isWishlistBusy ? "Updating…" : isWishlisted ? "Saved" : "Save"}</span>
            </button>
          )}
        </div>
        <h3>{book.title}</h3>
        <p className="book-author">by {book.author}</p>
        <div className="book-card-footer">
          <strong className="book-price">₹{book.price}</strong>
          <Link className="book-details-button" to={`/books/${bookId}`}>
            View Details <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>
    </article>
  );
};

export default BookCard;
