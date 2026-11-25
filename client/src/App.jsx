import { Routes, Route } from "react-router-dom";
import Home from "./Pages/Home";
import Login from "./Pages/Login";
import Register from "./Pages/Register";
import ForgotPassword from "./Pages/ForgotPassword";
import ResetPassword from "./Pages/ResetPassword";
import BookDetails from "./Pages/BookDetails";
import Dashboard from "./Pages/Dashboard";
import BookForm from "./Pages/BookForm";
import Profile from "./Pages/Profile";
import TransactionHistory from "./Pages/TransactionHistory";
import Wishlist from "./Pages/Wishlist";

function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password/:token" element={<ResetPassword />} />
      <Route path="/books/:id" element={<BookDetails />} />
      <Route path="/books/new" element={<BookForm />} />
      <Route path="/books/:id/edit" element={<BookForm />} />
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/profile" element={<Profile />} />
      <Route path="/transactions" element={<TransactionHistory />} />
      <Route path="/wishlist" element={<Wishlist />} />
    </Routes>
  );
}

export default App;