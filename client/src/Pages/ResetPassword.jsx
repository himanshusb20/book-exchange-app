import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import AuthEditorialPanel from "../components/AuthEditorialPanel";
import "./AuthLayout.css";
import "./ForgotPassword.css";

const ResetPassword = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState({ type: "", text: "" });
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setMessage({ type: "", text: "" });

    if (!password || !confirmPassword) {
      setMessage({ type: "error", text: "Please enter and confirm your new password." });
      return;
    }
    if (password.length < 6) {
      setMessage({ type: "error", text: "Password must be at least 6 characters." });
      return;
    }
    if (password !== confirmPassword) {
      setMessage({ type: "error", text: "Passwords do not match." });
      return;
    }

    setIsLoading(true);
    try {
      const response = await axios.post(
        `http://localhost:5000/api/auth/reset-password/${encodeURIComponent(token)}`,
        { password, confirmPassword }
      );
      setMessage({ type: "success", text: response.data.message });
      setPassword("");
      setConfirmPassword("");
    } catch (error) {
      setMessage({
        type: "error",
        text: error.response?.data?.message || "Unable to reset your password. Please try again.",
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
        description="Choose a new password to return to your BookSwap reading community."
      />

      <section className="forgot-password-card auth-form-panel" aria-labelledby="reset-password-title">
        <button type="button" className="forgot-password-brand" onClick={() => navigate("/")}>
          <span aria-hidden="true">📚</span> BookSwap
        </button>

        <div className="forgot-password-heading">
          <h1 id="reset-password-title">Reset your password</h1>
          <p>Choose a new password for your BookSwap account.</p>
        </div>

        <form className="forgot-password-form" onSubmit={handleSubmit} noValidate>
          <div className="forgot-password-field">
            <label htmlFor="newPassword">New password</label>
            <input
              id="newPassword"
              type="password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setMessage({ type: "", text: "" });
              }}
              autoComplete="new-password"
              aria-describedby={message.type === "error" ? "reset-password-message" : undefined}
            />
          </div>

          <div className="forgot-password-field">
            <label htmlFor="confirmNewPassword">Confirm new password</label>
            <input
              id="confirmNewPassword"
              type="password"
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                setMessage({ type: "", text: "" });
              }}
              autoComplete="new-password"
              aria-describedby={message.type === "error" ? "reset-password-message" : undefined}
            />
          </div>

          {message.text && (
            <p
              id="reset-password-message"
              className={`forgot-password-message ${message.type}`}
              role={message.type === "error" ? "alert" : "status"}
            >
              {message.text}
            </p>
          )}

          <button type="submit" className="forgot-password-submit-button" disabled={isLoading}>
            {isLoading ? "Resetting password…" : "Reset Password"}
          </button>
        </form>

        <Link className="forgot-password-back-link" to="/login">Return to Login</Link>
      </section>
    </main>
  );
};

export default ResetPassword;
