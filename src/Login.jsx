// Website login. Lot owners and their teams land on My Lots, drivers land on the map.
// It is one Park Aura account either way; the switch only picks which side opens.
import React, { useState } from "react";
import { supabase, badEmailLink } from "./supabaseClient";
import TermsOfService from "./TermsOfService";
import PrivacyPolicy from "./PrivacyPolicy";
import "./ownerDesk.css"; // brings in the font

const css = `
.li{--bg:#070F24;--ink:#E8F1FF;--soft:#A9BCDD;--link:#5CE1FF;--line:#2C5296;--bad:#FF8A95;min-height:100vh;min-height:100dvh;background:var(--bg);color:var(--ink);font-family:"Chakra Petch",-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-weight:500;font-size:16px;line-height:1.45;letter-spacing:0;position:relative}
.li *{box-sizing:border-box}
.li-form{width:100%;max-width:380px;margin:0 auto;text-align:center}
.li-brand{font:italic 700 24px Georgia,serif;color:inherit}
.li h1{font-size:32px;line-height:1.15;font-weight:800;letter-spacing:0;margin:16px 0 8px;color:inherit}
.li-sub{color:var(--soft);margin:0 0 24px}
.li-switch{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;border-radius:4px;border:1.5px solid var(--line);margin-bottom:20px}
.li-switch button{min-height:44px;border:0;border-radius:2px;font-family:inherit;font-weight:800;font-size:15px;line-height:1;color:var(--ink);cursor:pointer;box-shadow:none!important}
.li-switch button[aria-pressed=true]{background:#5CE1FF;color:#06152F}
.li form{display:grid;gap:16px}
.li label{display:block;font-weight:700;font-size:15px}
.li-in{display:block;width:100%;height:50px;margin-top:6px;padding:0 14px;border:1.5px solid var(--line);border-radius:3px;background:#0A1630;color:#E8F1FF;font-family:inherit;font-weight:400;font-size:16px;line-height:1;color-scheme:dark}
.li-pw{position:relative;display:block}
.li-pw .li-in{padding-right:70px}
.li-pw button{position:absolute;right:3px;top:3px;height:44px;padding:0 12px;border:0;font-family:inherit;font-weight:700;font-size:14px;line-height:1;color:#5CE1FF;cursor:pointer}
.li-go{min-height:52px;border:0;border-radius:3px;background:#2BF08A;color:#03130A;font-family:inherit;font-weight:800;font-size:17px;line-height:1;cursor:pointer}
.li-go:disabled{opacity:.65;cursor:default}
.li-text{border:0;padding:0 6px;min-height:44px;color:var(--link);font-family:inherit;font-weight:700;font-size:15px;line-height:1.3;text-decoration:underline;cursor:pointer}
.li-text,.li-pw button{box-shadow:none!important}
.li-more{display:flex;flex-direction:column;align-items:center;margin-top:12px}
.li-msg{margin:0;font-weight:700;font-size:15px}
.li-legal{margin:12px 0 0;font-size:13px;color:var(--soft)}
.li-legal button{font-size:13px;min-height:32px;padding:0 2px}
.li :focus-visible{outline:3px solid #F5B800;outline-offset:2px}
.li-back{position:absolute;top:16px;left:16px;z-index:2;min-height:44px;padding:0 14px;border:0;border-radius:2px;background:#0F2550;color:#fff;font-family:inherit;font-weight:700;font-size:15px;line-height:1;cursor:pointer}
.li-split{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(400px,1fr);min-height:100vh;min-height:100dvh}
.li-pane{display:flex;align-items:center;justify-content:center;padding:76px 32px 40px}
.li-side{background:#0A1630;border-right:1px solid #1E3B73;color:#fff;text-align:center}
.li-side>div{width:100%;max-width:640px}
.li-side h2{font-size:28px;line-height:1.2;font-weight:800;letter-spacing:0;margin:0 0 24px;color:#fff}
.li-side img{display:block;width:100%;border:1px solid #1E3B73}
.li-side p{margin:12px 0 0;font-size:13px;color:#E6ECF8}
@media (max-width:820px){
  .li-split{grid-template-columns:minmax(0,1fr)}
  .li-side{display:none}
  .li-main{padding:76px 20px 40px;align-items:flex-start}
}`;

const plain = (error) => {
  const m = (error?.message || "").toLowerCase();
  if (m.includes("invalid login")) return "That email and password don't match. Try again, or reset your password.";
  if (m.includes("not confirmed")) return "Open the email we sent you and tap the link first. Then log in here.";
  if (m.includes("already registered")) return "That email already has an account. Log in instead.";
  if (m.includes("rate limit") || m.includes("security purposes")) return "Too many tries. Wait a minute, then try again.";
  if (m.includes("fetch") || m.includes("network")) return "Couldn't connect. Check your internet and try again.";
  return error?.message || "Something went wrong. Try again.";
};

// The label can't wrap the Show button too, or a tap on "Show" would count as a tap on the box.
function Password({ label, value, onChange, isNew }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor="li-password">{label}</label>
      <span className="li-pw">
        <input id="li-password" className="li-in" type={show ? "text" : "password"} required minLength={isNew ? 6 : undefined} autoComplete={isNew ? "new-password" : "current-password"} value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" style={{ background: "transparent" }} aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
      </span>
    </div>
  );
}

// startMode: "login" | "signup" | "reset" | "newpass" (opened from the reset email)
export default function Login({ startSide = "owner", startMode = "login", onBack, onRemember, onLoggedIn }) {
  const [side, setSide] = useState(startSide);
  const [mode, setMode] = useState(startMode);
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(badEmailLink ? { bad: true, text: "That email link is old or was already used. Ask for a new one below." } : null);
  const [reading, setReading] = useState("");
  const owner = side === "owner";

  function go(next) { setMode(next); setNote(null); setPassword(""); }
  const bad = (text) => setNote({ bad: true, text });

  async function submit(e) {
    e.preventDefault();
    setNote(null);
    setBusy(true);
    // The email link opens a fresh page, so save the picked side now.
    if ((mode === "signup" || mode === "reset") && onRemember) onRemember(side);
    try {
      const mail = email.trim();
      if (mode === "signup") {
        if (!firstName.trim()) { bad("Please add your first name."); return; }
        const { data, error } = await supabase.auth.signUp({ email: mail, password, options: { data: { first_name: firstName.trim() }, emailRedirectTo: window.location.origin } });
        if (error) bad(plain(error));
        else if (data.session) onLoggedIn(data.session.user, side);
        else if (data.user?.identities?.length === 0) bad("That email already has an account. Log in instead.");
        else { go("login"); setNote({ text: `Almost done. Open the email we sent to ${mail} and tap the link.` }); }
      } else if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(mail, { redirectTo: window.location.origin });
        if (error) bad(plain(error));
        else setNote({ text: `If ${mail} has an account, a reset link is on its way. Check your spam folder too.` });
      } else if (mode === "newpass") {
        const { data, error } = await supabase.auth.updateUser({ password });
        if (error) bad(plain(error));
        else onLoggedIn(data.user, side);
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: mail, password });
        if (error) bad(plain(error));
        else onLoggedIn(data.user, side);
      }
    } catch (error) {
      bad(plain(error));
    } finally {
      setBusy(false);
    }
  }

  if (reading === "terms") return <TermsOfService onBack={() => setReading("")} />;
  if (reading === "privacy") return <PrivacyPolicy onBack={() => setReading("")} />;

  const title = { login: "Log In", signup: "Create Account", reset: "Reset Password", newpass: "New Password" }[mode];
  const sub = {
    login: owner ? "See your open spots, reports and team." : "Find and reserve parking.",
    signup: owner ? "Joining a team? Use the email your lot owner invited." : "One account for finding and listing parking.",
    reset: "We'll email you a link to pick a new password.",
    newpass: "Pick a new password for your account.",
  }[mode];
  const button = { login: "Log In", signup: "Create Account", reset: "Send Reset Link", newpass: "Save And Log In" }[mode];
  const text = { background: "transparent" };

  const form = (
    <div className="li-form">
      <div className="li-brand">Park Aura</div>
      <h1>{title}</h1>
      <p className="li-sub">{sub}</p>
      {(mode === "login" || mode === "signup") && (
        <div className="li-switch" role="group" aria-label="Who is logging in">
          <button type="button" aria-pressed={owner} style={owner ? undefined : text} onClick={() => setSide("owner")}>Lot Owner</button>
          <button type="button" aria-pressed={!owner} style={owner ? text : undefined} onClick={() => setSide("driver")}>Driver</button>
        </div>
      )}
      <form onSubmit={submit}>
        {mode === "signup" && <label>First Name<input className="li-in" type="text" required autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} /></label>}
        {mode !== "newpass" && <label>Email<input className="li-in" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>}
        {mode !== "reset" && <Password label={mode === "newpass" ? "New Password" : "Password"} value={password} onChange={setPassword} isNew={mode !== "login"} />}
        {note && <p className="li-msg" role={note.bad ? "alert" : "status"} style={{ color: note.bad ? "var(--bad)" : "var(--link)" }}>{note.text}</p>}
        <button type="submit" className="li-go" disabled={busy}>{busy ? "One Moment…" : button}</button>
      </form>
      <div className="li-more">
        {mode === "login" && <button type="button" className="li-text" style={text} onClick={() => go("reset")}>Forgot Your Password?</button>}
        {mode === "login" && <button type="button" className="li-text" style={text} onClick={() => go("signup")}>New Here? Create An Account</button>}
        {(mode === "signup" || mode === "reset") && <button type="button" className="li-text" style={text} onClick={() => go("login")}>Back To Log In</button>}
      </div>
      {mode !== "newpass" && (
        <p className="li-legal">By using Park Aura, you agree to our <button type="button" className="li-text" style={text} onClick={() => setReading("terms")}>Terms</button> and <button type="button" className="li-text" style={text} onClick={() => setReading("privacy")}>Privacy Policy</button>.</p>
      )}
    </div>
  );
  const back = onBack && <button type="button" className="li-back" onClick={onBack}>← Back</button>;

  return (
    <div className="li">
      <style>{css}</style>
      {back}
      <div className="li-split">
        <div className="li-pane li-side">
          <div>
            <h2>Every open spot in your lot, live.</h2>
            <img src="/landing/owner-overview.webp" alt="Park Aura owner website with open spots, a chart by hour and a table of lots" />
            <p>Example lots and numbers</p>
          </div>
        </div>
        <div className="li-pane li-main">{form}</div>
      </div>
    </div>
  );
}
