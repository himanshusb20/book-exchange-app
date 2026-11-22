import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import api, { getAssetUrl } from "../services/api";
import "./Dashboard.css";

const tabs = [
  ["overview", "Overview"],
  ["books", "My Books"],
  ["sent", "Sent Requests"],
  ["received", "Received Requests"],
  ["completed", "Completed"],
  ["notifications", "Notifications"],
];

const fetchDashboardData = async () => {
  const [books, sent, received, notifications] = await Promise.all([
    api.get("/books/mine"),
    api.get("/requests/sent"),
    api.get("/requests/received"),
    api.get("/notifications"),
  ]);
  return {
    books: books.data.books || [],
    sent: sent.data.requests || [],
    received: received.data.requests || [],
    notifications: notifications.data.notifications || [],
    unreadCount: notifications.data.unreadCount || 0,
  };
};

const getStoredUser = () => {
  try {
    return JSON.parse(window.localStorage.getItem("bookswapUser") || "null");
  } catch {
    return null;
  }
};

const Dashboard = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const user = getStoredUser();
  const [activeTab, setActiveTab] = useState("overview");
  const [data, setData] = useState({ books: [], sent: [], received: [], notifications: [], unreadCount: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(location.state?.message || "");

  useEffect(() => {
    if (!window.localStorage.getItem("bookswapToken")) {
      navigate("/login", { replace: true });
      return undefined;
    }

    let active = true;
    fetchDashboardData()
      .then((result) => { if (active) setData(result); })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load your dashboard.");
      })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [navigate]);

  const refresh = async () => {
    const result = await fetchDashboardData();
    setData(result);
  };

  const runAction = async (id, action, successMessage) => {
    setBusyId(id);
    setError("");
    setNotice("");
    try {
      await action();
      await refresh();
      setNotice(successMessage);
    } catch (actionError) {
      setError(actionError.response?.data?.message || "That action could not be completed.");
    } finally {
      setBusyId("");
    }
  };

  const completedBooks = data.books.filter((book) => ["Sold", "Exchanged"].includes(book.status));
  const completedRequests = [...data.sent, ...data.received].filter(
    (request) => request.status === "accepted" && ["Sold", "Exchanged"].includes(request.book?.status)
  );

  const renderBook = (book) => (
    <article className="dashboard-row" key={book._id}>
      <div className="dashboard-row-main">
        {book.image ? <img className="dashboard-thumbnail" src={getAssetUrl(book.image)} alt="" /> : <div className="dashboard-thumbnail dashboard-thumbnail-empty" aria-hidden="true">b.</div>}
        <div className="dashboard-row-copy">
          <Link to={`/books/${book._id}`} className="dashboard-row-title">{book.title}</Link>
          <span>{book.author} · {book.category}</span>
        </div>
      </div>
      <span className={`dashboard-status dashboard-status-${(book.status || "Available").toLowerCase()}`}>{book.status || "Available"}</span>
      <div className="dashboard-row-actions">
        {!["Sold", "Exchanged", "Reserved"].includes(book.status) && <Link className="dashboard-action-link" to={`/books/${book._id}/edit`}>Edit</Link>}
        {["Available", "Reserved"].includes(book.status) && (
          <button type="button" className="dashboard-action-link" disabled={busyId === book._id} onClick={() => runAction(book._id, () => api.patch(`/books/${book._id}/status`, { status: "Sold" }), "Listing marked sold.")}>Mark sold</button>
        )}
        {["Available", "Reserved"].includes(book.status) && (
          <button type="button" className="dashboard-action-link" disabled={busyId === book._id} onClick={() => runAction(book._id, () => api.patch(`/books/${book._id}/status`, { status: "Exchanged" }), "Listing marked exchanged.")}>Mark exchanged</button>
        )}
        {book.status === "Available" && (
          <button type="button" className="dashboard-action-link dashboard-action-danger" disabled={busyId === book._id} onClick={() => runAction(book._id, () => api.delete(`/books/${book._id}`), "Listing deleted.")}>Delete</button>
        )}
      </div>
    </article>
  );

  const renderRequest = (item, kind) => {
    const counterpart = kind === "sent" ? item.owner?.name : item.requester?.name;
    return (
      <article className="dashboard-row dashboard-request-row" key={item._id}>
        <div className="dashboard-row-copy">
          <Link to={item.book?._id ? `/books/${item.book._id}` : "/dashboard"} className="dashboard-row-title">{item.book?.title || "Book listing unavailable"}</Link>
          <span>{kind === "sent" ? "Owner" : "Requested by"} {counterpart || "BookSwap member"}</span>
        </div>
        <span className={`dashboard-status dashboard-status-${item.status}`}>{item.status}</span>
        <div className="dashboard-row-actions">
          {kind === "received" && item.status === "pending" && (
            <>
              <button type="button" className="dashboard-action-link" disabled={busyId === item._id} onClick={() => runAction(item._id, () => api.patch(`/requests/${item._id}`, { status: "accepted" }), "Request accepted.")}>Accept</button>
              <button type="button" className="dashboard-action-link dashboard-action-danger" disabled={busyId === item._id} onClick={() => runAction(item._id, () => api.patch(`/requests/${item._id}`, { status: "rejected" }), "Request rejected.")}>Reject</button>
            </>
          )}
          {kind === "sent" && item.status === "pending" && (
            <button type="button" className="dashboard-action-link dashboard-action-danger" disabled={busyId === item._id} onClick={() => runAction(item._id, () => api.delete(`/requests/${item._id}`), "Request cancelled.")}>Cancel</button>
          )}
        </div>
      </article>
    );
  };

  const renderNotification = (notification) => {
    const messages = {
      book_request: "sent a request for",
      request_accepted: "accepted your request for",
      request_rejected: "declined your request for",
    };
    return (
      <article className={`dashboard-row dashboard-notification ${notification.readAt ? "is-read" : "is-unread"}`} key={notification._id}>
        <div className="dashboard-row-copy">
          <strong>{notification.actor?.name || "A BookSwap member"} {messages[notification.type] || "updated"} {notification.book?.title || "a book"}</strong>
          <span>{new Date(notification.createdAt).toLocaleString()}</span>
        </div>
        {!notification.readAt && <button type="button" className="dashboard-action-link" disabled={busyId === notification._id} onClick={() => runAction(notification._id, () => api.patch(`/notifications/${notification._id}/read`), "Notification marked read.")}>Mark read</button>}
      </article>
    );
  };

  const renderEmpty = (text) => <div className="dashboard-empty"><span aria-hidden="true">✦</span><p>{text}</p></div>;

  const renderActivePanel = () => {
    if (activeTab === "books") return data.books.length ? data.books.map(renderBook) : renderEmpty("You have not listed any books yet.");
    if (activeTab === "sent") return data.sent.length ? data.sent.map((item) => renderRequest(item, "sent")) : renderEmpty("You have not requested a book yet.");
    if (activeTab === "received") return data.received.length ? data.received.map((item) => renderRequest(item, "received")) : renderEmpty("There are no requests for your books yet.");
    if (activeTab === "notifications") return data.notifications.length ? data.notifications.map(renderNotification) : renderEmpty("You are all caught up.");
    if (activeTab === "completed") {
      const uniqueBooks = new Map([...completedBooks, ...completedRequests.map((item) => item.book).filter(Boolean)].map((book) => [book._id, book]));
      const values = [...uniqueBooks.values()];
      return values.length ? values.map(renderBook) : renderEmpty("Completed sales and exchanges will appear here.");
    }
    return (
      <>
        <div className="dashboard-overview-columns">
          <section><h3>Recent books</h3>{data.books.slice(0, 3).map(renderBook)}{data.books.length === 0 && renderEmpty("List your first book to get started.")}</section>
          <section><h3>Incoming requests</h3>{data.received.filter((item) => item.status === "pending").slice(0, 3).map((item) => renderRequest(item, "received"))}{data.received.every((item) => item.status !== "pending") && renderEmpty("No requests need your attention.")}</section>
        </div>
      </>
    );
  };

  const title = tabs.find(([key]) => key === activeTab)?.[1] || "Overview";

  return (
    <div className="dashboard-page">
      <Navbar />
      <main className="dashboard-shell">
        <header className="dashboard-heading">
          <div>
            <span className="dashboard-kicker">YOUR BOOKSWAP SPACE</span>
            <h1>{activeTab === "overview" ? `Welcome${user?.name ? `, ${user.name.split(" ")[0]}` : " back"}` : title}</h1>
            <p>Keep track of your books and exchanges in one place.</p>
          </div>
          <div className="dashboard-heading-actions">
            <Link className="dashboard-secondary-action" to="/profile">Edit profile</Link>
            <Link className="dashboard-primary-action" to="/books/new"><span aria-hidden="true">＋</span> List a book</Link>
          </div>
        </header>

        <section className="dashboard-stats" aria-label="Dashboard statistics">
          <article><span>My books</span><strong>{data.books.length}</strong></article>
          <article><span>Requests to review</span><strong>{data.received.filter((item) => item.status === "pending").length}</strong></article>
          <article><span>Requests sent</span><strong>{data.sent.filter((item) => item.status === "pending").length}</strong></article>
          <article><span>Unread updates</span><strong>{data.unreadCount}</strong></article>
          <article><span>Completed transactions</span><strong>{completedBooks.length + completedRequests.length}</strong></article>
        </section>

        <div className="dashboard-workspace">
          <nav className="dashboard-tabs" aria-label="Dashboard sections">
            {tabs.map(([key, label]) => (
              <button type="button" key={key} className={activeTab === key ? "is-active" : ""} onClick={() => setActiveTab(key)}>
                {label}{key === "notifications" && data.unreadCount > 0 ? <span>{data.unreadCount}</span> : null}
              </button>
            ))}
          </nav>

          <section className="dashboard-panel" aria-labelledby="dashboard-panel-title">
            <div className="dashboard-panel-heading">
              <div><span className="dashboard-kicker">BOOKSWAP / {title.toUpperCase()}</span><h2 id="dashboard-panel-title">{title}</h2></div>
              {activeTab === "notifications" && data.unreadCount > 0 && <button type="button" className="dashboard-action-link" onClick={() => runAction("all", () => api.patch("/notifications/read-all"), "All notifications marked read.")}>Mark all read</button>}
            </div>
            {error && <p className="dashboard-alert dashboard-alert-error" role="alert">{error}</p>}
            {notice && <p className="dashboard-alert dashboard-alert-success" role="status">{notice}</p>}
            {isLoading ? <div className="dashboard-loading" role="status">Loading your dashboard…</div> : <div className="dashboard-list">{renderActivePanel()}</div>}
          </section>
        </div>
      </main>
    </div>
  );
};

export default Dashboard;