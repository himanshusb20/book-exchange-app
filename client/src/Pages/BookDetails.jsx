import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import api, { getAssetUrl } from "../services/api";
import "./BookDetails.css";

const BookDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [book, setBook] = useState(null);
  const [loadedId, setLoadedId] = useState("");
  const [isRequesting, setIsRequesting] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });
  const isLoading = loadedId !== id;

  useEffect(() => {
    let isCurrent = true;
    api.get(`/books/${id}`)
      .then((response) => {
        if (isCurrent) {
          setBook(response.data.book);
          setLoadedId(id);
        }
      })
      .catch((error) => {
        if (isCurrent) {
          setMessage({
            type: "error",
            text: error.response?.data?.message || "Unable to load this book. Please try again.",
          });
          setLoadedId(id);
        }
      });
    return () => { isCurrent = false; };
  }, [id]);

  const currentUser = (() => {
    try { return JSON.parse(window.localStorage.getItem("bookswapUser") || "null"); }
    catch { return null; }
  })();
  const isOwner = Boolean(book && currentUser?.id === (book.owner?._id || book.owner));

  const handleRequest = async () => {
    if (!window.localStorage.getItem("bookswapToken")) {
      navigate("/login");
      return;
    }
    if (isOwner) {
      setMessage({ type: "error", text: "This is your listing." });
      return;
    }

    setIsRequesting(true);
    setMessage({ type: "", text: "" });
    try {
      const response = await api.post("/requests", { bookId: book._id });
      setBook((current) => ({ ...current, status: "Requested" }));
      setMessage({ type: "success", text: response.data.message || "Your request was sent." });
    } catch (error) {
      setMessage({
        type: "error",
        text: error.response?.data?.message || "Unable to send your request. Please try again.",
      });
    } finally {
      setIsRequesting(false);
    }
  };

  if (isLoading) {
    return <main className="book-details-page"><div className="book-details-feedback" role="status">Loading book details…</div></main>;
  }

  if (!book) {
    return (
      <main className="book-details-page">
        <section className="book-not-found">
          <span className="details-eyebrow">The BookSwap collection</span>
          <h1>This story is not on our shelf.</h1>
          <p>{message.text || "We couldn’t find that book in the current collection."}</p>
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
              <img src={getAssetUrl(book.image)} alt={`${book.title} book cover`} />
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
          <p className="details-author">by <span>{book.author}</span>{book.owner?.name ? ` · listed by ${book.owner.name}` : ""}</p>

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
            <div>
              <span className="details-meta-label">Availability</span>
              <strong className={`details-status details-status-${(book.status || "Available").toLowerCase()}`}>
                {book.status || "Available"}
              </strong>
            </div>
          </div>

          <div className="details-price-block">
            <span className="details-meta-label">Asking price</span>
            <strong>₹{book.price}</strong>
          </div>

          {isOwner ? (
            <Link className="book-details-contact" to={`/books/${book._id}/edit`}>
              Manage your listing <span aria-hidden="true">↗</span>
            </Link>
          ) : (
            <button
              className="book-details-contact"
              onClick={handleRequest}
              disabled={isRequesting || !["Available", "Requested"].includes(book.status || "Available")}
            >
              {isRequesting ? "Sending request…" : "Request this book"} <span aria-hidden="true">↗</span>
            </button>
          )}
          {message.text && <p className={`details-feedback details-feedback-${message.type}`} role={message.type === "error" ? "alert" : "status"}>{message.text}</p>}
          <p className="details-note">{book.description || "A pre-loved book, ready to be read again."}</p>
        </div>
      </article>
    </main>
  );
};

export default BookDetails;
