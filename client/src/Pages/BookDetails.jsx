import { Link, useParams } from "react-router-dom";
import { books } from "../data/books";
import "./BookDetails.css";

const BookDetails = () => {
  const { id } = useParams();
  const book = books.find((item) => item.id === Number(id));

  if (!book) {
    return (
      <main className="book-details-page">
        <section className="book-not-found">
          <span className="details-eyebrow">The BookSwap collection</span>
          <h1>This story is not on our shelf.</h1>
          <p>We couldn’t find that book in the current collection.</p>
          <Link to="/" className="details-back-link">Return to the collection</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="book-details-page">
      <div className="details-topbar">
        <Link to="/" className="details-back-link">Back to books</Link>
        <span className="details-breadcrumb">BOOKSWAP <i>/</i> BOOK DETAILS</span>
      </div>

      <article className="book-details-layout">
        <div className="details-cover-stage">
          <span className="details-cover-label">A BOOKSWAP FIND</span>
          <div className="details-cover-frame">
            {book.image ? (
              <img src={book.image} alt={`${book.title} book cover`} />
            ) : (
              <div className="details-cover-fallback" aria-label="Book cover unavailable">
                <span aria-hidden="true">✦</span>
                <strong>{book.title}</strong>
                <small>BOOKSWAP EDITION</small>
              </div>
            )}
          </div>
          <span className="details-cover-caption">Good books deserve another reader.</span>
        </div>

        <div className="details-information">
          <span className="details-eyebrow">{book.category}</span>
          <h1>{book.title}</h1>
          <p className="details-author">by <span>{book.author}</span></p>

          <div className="details-rule" />

          <div className="details-meta">
            <div>
              <span className="details-meta-label">Condition</span>
              <strong className="details-condition">{book.condition}</strong>
            </div>
            <div>
              <span className="details-meta-label">Category</span>
              <strong>{book.category}</strong>
            </div>
          </div>

          <div className="details-price-block">
            <span className="details-meta-label">Asking price</span>
            <strong>₹{book.price}</strong>
          </div>

          <button className="book-details-contact">
            Contact Seller <span aria-hidden="true">↗</span>
          </button>
          <p className="details-note">A pre-loved book, ready to be read again.</p>
        </div>
      </article>
    </main>
  );
};

export default BookDetails;
