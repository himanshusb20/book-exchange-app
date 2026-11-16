import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import api from "../services/api";
import "./BookForm.css";

const initialForm = {
  title: "",
  author: "",
  category: "",
  condition: "Good",
  price: "",
  description: "",
  exchangeOption: "Sell",
};

const BookForm = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEditing = Boolean(id);
  const [form, setForm] = useState(initialForm);
  const [image, setImage] = useState(null);
  const [existingImage, setExistingImage] = useState("");
  const [isLoading, setIsLoading] = useState(isEditing);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });

  useEffect(() => {
    if (!window.localStorage.getItem("bookswapToken")) {
      navigate("/login", { replace: true });
      return undefined;
    }
    if (!isEditing) return undefined;

    let active = true;
    api.get(`/books/${id}`)
      .then(({ data }) => {
        if (!active) return;
        const book = data.book;
        setForm({
          title: book.title || "",
          author: book.author || "",
          category: book.category || "",
          condition: book.condition || "Good",
          price: String(book.price ?? ""),
          description: book.description || "",
          exchangeOption: book.exchangeOption || "Sell",
        });
        setExistingImage(book.image || "");
      })
      .catch((error) => {
        if (active) setMessage({ type: "error", text: error.response?.data?.message || "Unable to load this listing." });
      })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [id, isEditing, navigate]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setMessage({ type: "", text: "" });
  };

  const handleImageChange = (event) => {
    const file = event.target.files?.[0] || null;
    if (file && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setMessage({ type: "error", text: "Choose a JPEG, PNG, or WebP image." });
      event.target.value = "";
      return;
    }
    if (file && file.size > 5 * 1024 * 1024) {
      setMessage({ type: "error", text: "The image must be 5 MB or smaller." });
      event.target.value = "";
      return;
    }
    setImage(file);
    setMessage({ type: "", text: "" });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsSaving(true);
    setMessage({ type: "", text: "" });
    const body = new FormData();
    Object.entries(form).forEach(([key, value]) => body.append(key, value));
    if (image) body.append("image", image);

    try {
      if (isEditing) await api.put(`/books/${id}`, body);
      else await api.post("/books", body);
      navigate("/dashboard", { state: { message: isEditing ? "Listing updated." : "Book listed." } });
    } catch (error) {
      setMessage({ type: "error", text: error.response?.data?.message || "Unable to save this listing. Please try again." });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return <main className="book-form-page"><Navbar /><p className="book-form-feedback">Loading listing…</p></main>;

  return (
    <div className="book-form-page">
      <Navbar />
      <main className="book-form-shell">
        <Link className="book-form-back" to="/dashboard">← Dashboard</Link>
        <header className="book-form-heading">
          <span className="dashboard-kicker">YOUR BOOKSWAP SHELF</span>
          <h1>{isEditing ? "Edit your listing" : "List a book"}</h1>
          <p>Share accurate details so the next reader knows what to expect.</p>
        </header>
        <form className="book-form" onSubmit={handleSubmit}>
          <div className="book-form-grid">
            <label>Book title<input name="title" maxLength="160" value={form.title} onChange={handleChange} required /></label>
            <label>Author<input name="author" maxLength="120" value={form.author} onChange={handleChange} required /></label>
            <label>Category<input name="category" maxLength="80" value={form.category} onChange={handleChange} required /></label>
            <label>Condition<select name="condition" value={form.condition} onChange={handleChange}><option>Like New</option><option>Good</option><option>Used</option></select></label>
            <label>Price (₹)<input name="price" type="number" min="0.01" max="1000000" step="0.01" value={form.price} onChange={handleChange} required /></label>
            <label>Listing type<select name="exchangeOption" value={form.exchangeOption} onChange={handleChange}><option>Sell</option><option>Exchange</option><option>Both</option></select></label>
            <label className="book-form-wide">Description<textarea name="description" maxLength="2000" rows="5" value={form.description} onChange={handleChange} required /></label>
            <label className="book-form-wide">Cover image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageChange} />{image ? <span>Selected: {image.name}</span> : existingImage ? <span>Current image will remain unless you choose a replacement.</span> : <span>JPEG, PNG, or WebP; maximum 5 MB.</span>}</label>
          </div>
          {message.text && <p className="book-form-message" role="alert">{message.text}</p>}
          <div className="book-form-actions"><Link to="/dashboard">Cancel</Link><button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : isEditing ? "Save changes" : "Publish listing"}</button></div>
        </form>
      </main>
    </div>
  );
};

export default BookForm;