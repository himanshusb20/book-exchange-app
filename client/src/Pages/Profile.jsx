import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import api, { getAssetUrl } from "../services/api";
import "./Dashboard.css";
import "./Profile.css";

const emptyForm = { name: "", phone: "" };

const Profile = () => {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [isPhotoUploading, setIsPhotoUploading] = useState(false);
  const [photoProgress, setPhotoProgress] = useState(null);
  const [photoError, setPhotoError] = useState("");
  const [profilePhotoFailed, setProfilePhotoFailed] = useState(false);
  const photoInputRef = useRef(null);
  const photoPreview = useMemo(
    () => selectedPhoto ? URL.createObjectURL(selectedPhoto) : "",
    [selectedPhoto]
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  useEffect(() => {
    if (!window.localStorage.getItem("bookswapToken")) {
      navigate("/login", { replace: true });
      return undefined;
    }

    let active = true;
    api.get("/auth/profile")
      .then((response) => {
        if (!active) return;
        const nextProfile = response.data.profile;
        setProfile(nextProfile);
        setForm({ name: nextProfile.name || "", phone: nextProfile.phone || "" });
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.response?.status === 401) {
          window.localStorage.removeItem("bookswapToken");
          window.localStorage.removeItem("bookswapUser");
          navigate("/login", { replace: true, state: { message: "Please log in to view your profile." } });
          return;
        }
        setError(requestError.response?.data?.message || "Unable to load your profile. Please try again.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => { active = false; };
  }, [navigate]);

  const startEditing = () => {
    if (!profile) return;
    setForm({ name: profile.name || "", phone: profile.phone || "" });
    setError("");
    setNotice("");
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setForm({ name: profile?.name || "", phone: profile?.phone || "" });
    setSelectedPhoto(null);
    setPhotoError("");
    setError("");
    setIsEditing(false);
  };

  const handlePhotoSelection = (event) => {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    setPhotoError("");
    setNotice("");

    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setSelectedPhoto(null);
      setPhotoError("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setSelectedPhoto(null);
      setPhotoError("The photo must be 5 MB or smaller.");
      return;
    }
    setSelectedPhoto(file);
  };

  const expireSession = () => {
    window.localStorage.removeItem("bookswapToken");
    window.localStorage.removeItem("bookswapUser");
    navigate("/login", { replace: true, state: { message: "Your session has expired. Please log in again." } });
  };

  const handlePhotoUpload = async () => {
    if (!selectedPhoto || isPhotoUploading) return;

    const body = new FormData();
    body.append("image", selectedPhoto);
    setIsPhotoUploading(true);
    setPhotoProgress(0);
    setPhotoError("");
    setError("");
    setNotice("");

    try {
      const response = await api.post("/auth/profile/photo", body, {
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            setPhotoProgress(Math.round((progressEvent.loaded / progressEvent.total) * 100));
          }
        },
      });
      setProfile((current) => ({ ...current, profilePhotoUrl: response.data.profilePhotoUrl || "" }));
      setProfilePhotoFailed(false);
      setSelectedPhoto(null);
      setNotice(response.data.message || "Profile photo updated successfully.");
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        expireSession();
        return;
      }
      setPhotoError(requestError.response?.data?.message || "Unable to upload your photo. Please try again.");
    } finally {
      setIsPhotoUploading(false);
      setPhotoProgress(null);
    }
  };

  const handlePhotoRemoval = async () => {
    if (isPhotoUploading) return;
    setIsPhotoUploading(true);
    setPhotoError("");
    setError("");
    setNotice("");

    try {
      const response = await api.delete("/auth/profile/photo");
      setProfile((current) => ({ ...current, profilePhotoUrl: response.data.profilePhotoUrl || "" }));
      setProfilePhotoFailed(false);
      setNotice(response.data.message || "Profile photo removed successfully.");
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        expireSession();
        return;
      }
      setPhotoError(requestError.response?.data?.message || "Unable to remove your photo. Please try again.");
    } finally {
      setIsPhotoUploading(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!form.name.trim()) {
      setError("Full name is required.");
      return;
    }
    if (form.name.trim().length > 100) {
      setError("Name must be 100 characters or fewer.");
      return;
    }
    const phone = form.phone.trim();
    if (phone && (!/^\+?[\d\s().-]+$/.test(phone) || phone.replace(/\D/g, "").length < 7 || phone.replace(/\D/g, "").length > 15)) {
      setError("Enter a valid phone number with 7 to 15 digits.");
      return;
    }

    setIsSaving(true);
    try {
      const response = await api.put("/auth/profile", {
        name: form.name.trim(),
        phone,
      });
      setProfile(response.data.profile);
      setForm({ name: response.data.profile.name, phone: response.data.profile.phone || "" });
      setIsEditing(false);
      setNotice(response.data.message || "Profile updated successfully.");

      try {
        const storedUser = JSON.parse(window.localStorage.getItem("bookswapUser") || "null");
        if (storedUser && typeof storedUser === "object") {
          window.localStorage.setItem("bookswapUser", JSON.stringify({ ...storedUser, name: response.data.profile.name }));
        }
      } catch {
        window.localStorage.removeItem("bookswapUser");
      }
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        window.localStorage.removeItem("bookswapToken");
        window.localStorage.removeItem("bookswapUser");
        navigate("/login", { replace: true, state: { message: "Your session has expired. Please log in again." } });
        return;
      }
      setError(requestError.response?.data?.message || "Unable to save your profile. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const stats = profile?.stats || {};

  return (
    <div className="profile-page dashboard-page">
      <Navbar />
      <main className="profile-shell">
        <header className="profile-heading">
          <div>
            <span className="dashboard-kicker">YOUR BOOKSWAP SPACE</span>
            <h1>Your Profile</h1>
            <p>Manage your account details and see your BookSwap activity.</p>
          </div>
          <Link className="dashboard-secondary-action" to="/dashboard">Back to dashboard</Link>
        </header>

        {error && <p className="profile-alert profile-alert-error" role="alert">{error}</p>}
        {notice && <p className="profile-alert profile-alert-success" role="status">{notice}</p>}

        {isLoading ? (
          <div className="profile-state" role="status">Loading your profile…</div>
        ) : !profile ? (
          <div className="profile-state">
            <p>Your profile could not be displayed.</p>
            {!error && <button type="button" className="dashboard-action-link" onClick={() => window.location.reload()}>Try again</button>}
          </div>
        ) : (
          <>
            <section className="profile-card" aria-labelledby="profile-details-title">
              <div className="profile-card-heading">
                <div className="profile-avatar">
                  {profile.profilePhotoUrl && !profilePhotoFailed ? (
                    <img
                      src={getAssetUrl(profile.profilePhotoUrl)}
                      alt={`${profile.name}'s profile`}
                      onError={() => setProfilePhotoFailed(true)}
                    />
                  ) : (
                    <span aria-hidden="true">{profile.name?.trim().charAt(0).toUpperCase() || "B"}</span>
                  )}
                </div>
                <div>
                  <span className="dashboard-kicker">ACCOUNT DETAILS</span>
                  <h2 id="profile-details-title">{profile.name}</h2>
                  <p>Member since {profile.createdAt ? new Date(profile.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "date unavailable"}</p>
                </div>
                {!isEditing && <button type="button" className="dashboard-primary-action profile-edit-button" onClick={startEditing}>Edit profile</button>}
              </div>

              {isEditing ? (
                <form className="profile-form" onSubmit={handleSubmit}>
                  <section className="profile-photo-editor" aria-labelledby="profile-photo-title">
                    <div className="profile-photo-preview">
                      {photoPreview ? (
                        <img src={photoPreview} alt="Selected profile photo preview" />
                      ) : profile.profilePhotoUrl && !profilePhotoFailed ? (
                        <img
                          src={getAssetUrl(profile.profilePhotoUrl)}
                          alt={`${profile.name}'s current profile photo`}
                          onError={() => setProfilePhotoFailed(true)}
                        />
                      ) : (
                        <span aria-hidden="true">{profile.name?.trim().charAt(0).toUpperCase() || "B"}</span>
                      )}
                    </div>
                    <div className="profile-photo-controls">
                      <strong id="profile-photo-title">Profile photo</strong>
                      <p>JPEG, PNG, or WebP. Maximum file size 5 MB.</p>
                      <input
                        ref={photoInputRef}
                        className="profile-photo-input"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePhotoSelection}
                        aria-label="Choose a profile photo"
                      />
                      <div className="profile-photo-actions">
                        <button
                          type="button"
                          className="dashboard-secondary-action"
                          onClick={() => photoInputRef.current?.click()}
                          disabled={isPhotoUploading}
                        >
                          {profile.profilePhotoUrl ? "Change photo" : "Choose photo"}
                        </button>
                        {selectedPhoto && (
                          <>
                            <button
                              type="button"
                              className="dashboard-primary-action"
                              onClick={handlePhotoUpload}
                              disabled={isPhotoUploading}
                            >
                              {isPhotoUploading ? "Uploading…" : "Save photo"}
                            </button>
                            <button
                              type="button"
                              className="dashboard-action-link"
                              onClick={() => { setSelectedPhoto(null); setPhotoError(""); }}
                              disabled={isPhotoUploading}
                            >
                              Discard
                            </button>
                          </>
                        )}
                        {profile.profilePhotoUrl && !selectedPhoto && (
                          <button
                            type="button"
                            className="dashboard-action-link profile-photo-remove"
                            onClick={handlePhotoRemoval}
                            disabled={isPhotoUploading}
                          >
                            {isPhotoUploading ? "Removing…" : "Remove photo"}
                          </button>
                        )}
                      </div>
                      {isPhotoUploading && (
                        <div className="profile-photo-progress" role="status" aria-live="polite">
                          <progress max="100" value={photoProgress ?? undefined} />
                          <span>{photoProgress === null ? "Uploading photo…" : `Uploading photo: ${photoProgress}%`}</span>
                        </div>
                      )}
                      {photoError && <p className="profile-photo-error" role="alert">{photoError}</p>}
                    </div>
                  </section>
                  <label>
                    Full name
                    <input
                      type="text"
                      autoComplete="name"
                      maxLength={100}
                      value={form.name}
                      onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                      required
                    />
                  </label>
                  <label>
                    Email address
                    <input type="email" value={profile.email} readOnly />
                    <span>Email address cannot be changed here.</span>
                  </label>
                  <label>
                    Phone number
                    <input
                      type="tel"
                      autoComplete="tel"
                      maxLength={25}
                      placeholder="+1 415 555 0100"
                      value={form.phone}
                      onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
                    />
                  </label>
                  <div className="profile-form-actions">
                    <button type="button" className="dashboard-secondary-action" onClick={cancelEditing} disabled={isSaving}>Cancel</button>
                    <button type="submit" className="dashboard-primary-action" disabled={isSaving}>
                      {isSaving ? "Saving…" : "Save changes"}
                    </button>
                  </div>
                </form>
              ) : (
                <dl className="profile-details">
                  <div><dt>Full name</dt><dd>{profile.name}</dd></div>
                  <div><dt>Email address</dt><dd>{profile.email}</dd></div>
                  <div><dt>Phone number</dt><dd>{profile.phone || "Not added yet"}</dd></div>
                </dl>
              )}
            </section>

            <section className="profile-stats" aria-label="Your BookSwap activity">
              <article><span>Listed books</span><strong>{stats.booksCount ?? 0}</strong></article>
              <article><span>Sent requests</span><strong>{stats.sentRequestsCount ?? 0}</strong></article>
              <article><span>Received requests</span><strong>{stats.receivedRequestsCount ?? 0}</strong></article>
            </section>
          </>
        )}
      </main>
    </div>
  );
};

export default Profile;
