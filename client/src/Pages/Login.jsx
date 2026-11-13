import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import AuthEditorialPanel from "../components/AuthEditorialPanel";
import "./AuthLayout.css";
import "./Login.css";

const Login = () => {
  const navigate = useNavigate();
  const rememberedEmail = window.localStorage.getItem("bookswapRememberedEmail") || "";
  const [email, setEmail] = useState(rememberedEmail);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(Boolean(rememberedEmail));
  const [message, setMessage] = useState({ type: "", text: "" });
  const [isLoading, setIsLoading] = useState(false);

  const clearMessage = () => setMessage({ type: "", text: "" });

  const handleLogin = async (event) => {
    event.preventDefault();
    setMessage({ type: "", text: "" });

    if (!email.trim() || !password) {
      setMessage({ type: "error", text: "Please enter both your email address and password." });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setMessage({ type: "error", text: "Please enter a valid email address." });
      return;
    }
    if (password.length < 6) {
      setMessage({ type: "error", text: "Password must contain at least 6 characters." });
      return;
    }

    if (rememberMe) {
      window.localStorage.setItem("bookswapRememberedEmail", email.trim());
    } else {
      window.localStorage.removeItem("bookswapRememberedEmail");
    }

    setIsLoading(true);
    try {
      const response = await axios.post("http://localhost:5000/api/auth/login", {
        email: email.trim(),
        password,
      });

      const { token, user } = response.data || {};
      if (typeof token !== "string" || !token || !user) {
        throw new Error("The server returned an invalid login response. Please try again.");
      }

      window.localStorage.setItem("bookswapToken", token);
      window.localStorage.setItem("bookswapUser", JSON.stringify({
        id: user.id,
        name: user.name,
        email: user.email,
      }));
      navigate("/");
    } catch (error) {
      const messageText = error.response?.data?.message
        || error.message
        || "Unable to log in. Please try again.";
      setMessage({ type: "error", text: messageText });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="auth-page login-page">
      <AuthEditorialPanel
        eyebrow="A better kind of bookshelf"
        title={<>Your next chapter starts <em>here.</em></>}
        description="Find the books you need, and pass along the ones that have meant something to you."
      />

      <section className="login-card auth-form-panel" aria-labelledby="login-title">
        <button type="button" className="login-brand" onClick={() => navigate("/")}>
          <span className="login-brand-icon" aria-hidden="true">📚</span>
          <span>BookSwap</span>
        </button>

        <div className="login-heading">
          <span className="login-heading-eyebrow">Student book community</span>
          <h1 id="login-title">Welcome back to BookSwap</h1>
          <p>Log in to continue your book-sharing journey.</p>
        </div>

        <form className="login-form" onSubmit={handleLogin} noValidate>
          <div className="login-field">
            <label htmlFor="loginEmail">Email address</label>
            <input
              id="loginEmail"
              type="email"
              placeholder="student@example.com"
              value={email}
              onChange={(event) => { setEmail(event.target.value); clearMessage(); }}
              autoComplete="email"
              aria-describedby={message.type === "error" ? "login-message" : undefined}
            />
          </div>

          <div className="login-field">
            <label htmlFor="loginPassword">Password</label>
            <div className="login-password-wrapper">
              <input
                id="loginPassword"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(event) => { setPassword(event.target.value); clearMessage(); }}
                autoComplete="current-password"
                aria-describedby={message.type === "error" ? "login-message" : undefined}
              />
              <button
                type="button"
                className="login-password-toggle"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          <div className="login-options">
            <label className="remember-me">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(event) => setRememberMe(event.target.checked)}
              />
              <span>Remember me</span>
            </label>
            <Link className="login-forgot-link" to="/forgot-password">Forgot password?</Link>
          </div>

          {message.text && (
            <p
              id="login-message"
              className={`login-message ${message.type}`}
              role={message.type === "error" ? "alert" : "status"}
            >
              {message.text}
            </p>
          )}

          <button type="submit" className="login-submit-button" disabled={isLoading}>
            <span>{isLoading ? "Signing in…" : "Log in"}</span>
            {!isLoading && <span aria-hidden="true">→</span>}
          </button>
        </form>

        <p className="login-footer-link">
          Don&apos;t have an account? <Link to="/register">Create account</Link>
        </p>
        <button type="button" className="login-back-home" onClick={() => navigate("/")}>
          ← Back to Home
        </button>
      </section>
    </main>
  );
};

export default Login;
