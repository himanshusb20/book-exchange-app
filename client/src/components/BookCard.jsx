import { useState } from "react";
import { Link } from "react-router-dom";
import "./BookCard.css";

const BookCard = ({ book }) => {
  const [imageFailed, setImageFailed] = useState(false);
  const condition = book.condition || "Condition not listed";
  const conditionClass = condition.toLowerCase().replaceAll(" ", "-");
  const hasImage = Boolean(book.image) && !imageFailed;

  return (
    <article className="book-card">
      <Link
        className="book-card-cover-link"
        to={`/books/${book.id}`}
        aria-label={`View details for ${book.title}`}
      >
        <div className={`book-cover-wrap ${!hasImage ? "has-cover-fallback" : ""}`}>
          {hasImage ? (
            <img
              className="book-cover"
              src={book.image}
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
        </div>
      </Link>

      <div className="book-card-content">
        <span className="book-category">{book.category}</span>
        <h3>{book.title}</h3>
        <p className="book-author">by {book.author}</p>
        <div className="book-card-footer">
          <strong className="book-price">₹{book.price}</strong>
          <Link className="book-details-button" to={`/books/${book.id}`}>
            View Details <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>
    </article>
  );
};

export default BookCard;
