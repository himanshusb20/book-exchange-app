import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import api, { getAssetUrl } from "../services/api";
import "./TransactionHistory.css";

const filters = [
  ["all", "All"],
  ["pending", "Pending"],
  ["accepted", "Accepted"],
  ["rejected", "Rejected"],
  ["completed", "Completed"],
];

const formatDate = (date) => new Date(date).toLocaleDateString(undefined, {
  year: "numeric",
  month: "long",
  day: "numeric",
});

const TransactionHistory = () => {
  const navigate = useNavigate();
  const [transactions, setTransactions] = useState([]);
  const [activeFilter, setActiveFilter] = useState("all");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!window.localStorage.getItem("bookswapToken")) {
      navigate("/login", { replace: true });
      return undefined;
    }

    let active = true;
    api.get("/requests/transactions")
      .then((response) => {
        if (active) setTransactions(response.data.transactions || []);
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.response?.status === 401) {
          window.localStorage.removeItem("bookswapToken");
          window.localStorage.removeItem("bookswapUser");
          navigate("/login", { replace: true, state: { message: "Please log in to view your transaction history." } });
          return;
        }
        setError(requestError.response?.data?.message || "Unable to load transaction history.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => { active = false; };
  }, [navigate]);

  const visibleTransactions = useMemo(
    () => activeFilter === "all"
      ? transactions
      : transactions.filter((transaction) => transaction.status === activeFilter),
    [activeFilter, transactions]
  );

  return (
    <div className="transactions-page">
      <Navbar />
      <main className="transactions-shell">
        <header className="transactions-heading">
          <div>
            <span className="dashboard-kicker">YOUR BOOKSWAP SPACE</span>
            <h1>Transaction history</h1>
            <p>Keep track of book requests, decisions, and completed exchanges.</p>
          </div>
          <Link className="dashboard-secondary-action" to="/dashboard">Back to dashboard</Link>
        </header>

        <nav className="transaction-filters" aria-label="Filter transactions">
          {filters.map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={activeFilter === value ? "is-active" : ""}
              aria-pressed={activeFilter === value}
              onClick={() => setActiveFilter(value)}
            >
              {label}
            </button>
          ))}
        </nav>

        {error && <p className="transactions-error" role="alert">{error}</p>}
        {isLoading ? (
          <div className="transactions-state" role="status">Loading your transaction history…</div>
        ) : error ? null : visibleTransactions.length === 0 ? (
          <div className="transactions-state">
            <span aria-hidden="true">✦</span>
            <p>{activeFilter === "all" ? "Your book requests and transactions will appear here." : `No ${activeFilter} transactions found.`}</p>
          </div>
        ) : (
          <section className="transaction-list" aria-label="Transactions">
            {visibleTransactions.map((transaction) => (
              <article className="transaction-card" key={transaction.id}>
                {transaction.book.image
                  ? <img className="transaction-book-image" src={getAssetUrl(transaction.book.image)} alt="" />
                  : <div className="transaction-book-image transaction-book-placeholder" aria-hidden="true">b.</div>}
                <div className="transaction-book-details">
                  <span className="transaction-type">{transaction.transactionType}</span>
                  <h2>{transaction.book.title}</h2>
                  {transaction.book.author && <p>by {transaction.book.author}</p>}
                </div>
                <dl className="transaction-participants">
                  <div><dt>Requester</dt><dd>{transaction.requester.name}</dd></div>
                  <div><dt>Book owner</dt><dd>{transaction.owner.name}</dd></div>
                </dl>
                <div className="transaction-meta">
                  <span className={`transaction-status transaction-status-${transaction.status}`}>
                    {transaction.status}
                  </span>
                  <time dateTime={transaction.date}>{formatDate(transaction.date)}</time>
                  <span className="transaction-role">You are the {transaction.role}</span>
                </div>
              </article>
            ))}
          </section>
        )}
      </main>
    </div>
  );
};

export default TransactionHistory;
