import { books } from "../data/books";

const AuthEditorialPanel = ({ eyebrow, title, description }) => (
  <aside className="auth-story-panel">
    <a className="auth-story-brand" href="/" aria-label="BookSwap home">
      <span className="auth-story-brand-mark" aria-hidden="true">b.</span>
      <span>BookSwap</span>
    </a>

    <div className="auth-story-copy">
      <span className="auth-story-eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
      <p>{description}</p>
    </div>

    <div className="auth-story-book" aria-label={`${books[0].title} book cover`}>
      <img src={books[0].image} alt={`${books[0].title} cover`} />
      <div className="auth-story-book-caption">
        <span>FROM A STUDENT BOOKSHELF</span>
        <strong>{books[0].title}</strong>
        <small>by {books[0].author}</small>
      </div>
    </div>

    <p className="auth-story-footer">Read it. Love it. Pass it on.</p>
  </aside>
);

export default AuthEditorialPanel;
