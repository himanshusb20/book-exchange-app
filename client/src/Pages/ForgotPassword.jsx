import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import AuthEditorialPanel from "../components/AuthEditorialPanel";
import "./AuthLayout.css";
import "./ForgotPassword.css";

const ForgotPassword = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState({ type: "", text: "" });
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setMessage({ type: "", text: "" });

    if (!email.trim()) {
      setMessage({ type: "error", text: "Please enter your email address." });
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setMessage({ type: "error", text: "Please enter a valid email address." });
      return;
    }

    setIsLoading(true);
    try {
      const response = await axios.post("http://localhost:5000/api/auth/forgot-password", {
        email: email.trim(),
      });
      setMessage({ type: "success", text: response.data.message });
    } catch (error) {
      setMessage({
        type: "error",
        text: error.response?.data?.message || "Unable to request a password reset. Please try again.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="auth-page forgot-password-page">
      <AuthEditorialPanel
        eyebrow="A well-loved story"
        title={<>There is always <em>another chapter.</em></>}
        description="We’ll help you find your way back to your BookSwap reading community."
      />

      <section className="forgot-password-card auth-form-panel" aria-labelledby="forgot-password-title">
        <button type="button" className="forgot-password-brand" onClick={() => navigate("/")}>
          <span aria-hidden="true">📚</span> BookSwap
        </button>

        <div className="forgot-password-heading">
          <h1 id="forgot-password-title">Forgot your password?</h1>
          <p>Enter your email address to request password recovery.</p>
        </div>

        <form className="forgot-password-form" onSubmit={handleSubmit} noValidate>
          <div className="forgot-password-field">
            <label htmlFor="forgotEmail">Email address</label>
            <input
              id="forgotEmail"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setMessage({ type: "", text: "" });
              }}
              autoComplete="email"
              aria-describedby={message.type === "error" ? "forgot-password-message" : undefined}
            />
          </div>

          {message.text && (
            <p
              id="forgot-password-message"
              className={`forgot-password-message ${message.type}`}
              role={message.type === "error" ? "alert" : "status"}
            >
              {message.text}
            </p>
          )}

          <button type="submit" className="forgot-password-submit-button" disabled={isLoading}>
            {isLoading ? "Sending reset link…" : "Submit"}
          </button>
        </form>

        <Link className="forgot-password-back-link" to="/login">Return to Login</Link>
      </section>
    </main>
  );
};

export default ForgotPassword;
