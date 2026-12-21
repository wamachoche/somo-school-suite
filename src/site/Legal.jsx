import { Link } from 'react-router-dom';
import { SiteHeader, SiteFooter, CONTACT_EMAIL } from './Chrome.jsx';

const LAST_UPDATED = 'December 2026';

function Shell({ title, intro, children }) {
  return (
    <>
      <SiteHeader />
      <main className="legal-page">
        <div className="container">
          <div className="legal-head">
            <span className="label">Somo School Suite</span>
            <h1>{title}</h1>
            <p className="legal-intro">{intro}</p>
            <p className="legal-updated">Last updated: {LAST_UPDATED}</p>
          </div>
          <div className="legal-body">{children}</div>
          <p className="legal-back">
            <Link to="/">← Back to the website</Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

function Privacy() {
  return (
    <Shell
      title="Privacy policy"
      intro="This page explains what Somo stores, who can see it and how a school can get its data back or remove it."
    >
      <h2>The demo workspace</h2>
      <p>
        The demo opens from the “Open the demo” page. It needs no email or
        password. The sample school, marks and fee records live in your browser
        only. They are not sent to our server, and they disappear when you clear
        the browser data or sign out.
      </p>

      <h2>A real school account</h2>
      <p>
        When a school registers, we store the school name, county, the admin
        email and a hashed password on our server. Teachers, learners and parents
        that the school adds are stored in the same school workspace. We do not
        sell this data and we do not use it for advertising.
      </p>

      <h2>Who can access learner and guardian data</h2>
      <ul>
        <li>School admins see every record in their school.</li>
        <li>Teachers see the learners and classes in their school.</li>
        <li>Learners see their own marks and timetable.</li>
        <li>Parents see the learner or learners linked to their account.</li>
      </ul>
      <p>
        These rules are enforced on the server for every request, not only in
        the screen. See <Link to="/security">Data &amp; security</Link> for more.
      </p>

      <h2>Export and deletion</h2>
      <p>
        A school can ask for a copy of its data, or ask us to delete the whole
        workspace, by emailing{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. We reply to the
        admin email on the account. Deletion removes the school workspace and its
        records from our database.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about privacy: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        We do not claim any certification or legal compliance that we cannot
        show you on request.
      </p>
    </Shell>
  );
}

function Terms() {
  return (
    <Shell
      title="Terms of service"
      intro="Plain terms for using Somo. This is not legal advice; ask your school to review it before you rely on it."
    >
      <h2>Using Somo</h2>
      <p>
        Somo is a school records tool. You may use it only for a school you are
        allowed to represent. Do not enter data you do not have permission to
        keep, and do not try to access another school’s workspace.
      </p>

      <h2>Accounts and passwords</h2>
      <p>
        Keep your password private. Tell us at{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> if you think an
        account is no longer safe. The demo needs no password and holds no real
        records.
      </p>

      <h2>Pricing</h2>
      <p>
        Prices on the pricing page and in the calculator are estimates. The final
        price is the one we confirm with your school in writing. Setup fees and
        plan limits are shown on the pricing page.
      </p>

      <h2>Your data</h2>
      <p>
        Your school owns its records. You can export them at any time and ask us
        to delete the workspace. We do not claim certifications or backups that
        we cannot show you.
      </p>

      <h2>Availability</h2>
      <p>
        We work to keep Somo online, but we do not promise a specific uptime
        figure here. Plan for your own copies of important records.
      </p>

      <h2>Contact</h2>
      <p>
        For anything in these terms: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </Shell>
  );
}

function Security() {
  return (
    <Shell
      title="Data and security"
      intro="What we actually do with school data, and what we do not claim."
    >
      <h2>Where data lives</h2>
      <ul>
        <li>
          <b>Demo:</b> in your browser only. No server call stores it.
        </li>
        <li>
          <b>Real account:</b> in a hosted Postgres database. The website talks
          to our API over HTTPS.
        </li>
      </ul>

      <h2>Passwords and sessions</h2>
      <p>
        Real passwords are stored only as a slow hash (bcrypt). A sign-in sets an
        HttpOnly, Secure cookie. It ends after 8 hours, or after 30 minutes with
        no activity. A new sign-in, a password change or signing out ends the
        older sessions. Five wrong passwords lock the account for 15 minutes.
      </p>
      <p>
        Every write, including sign-in and registration, needs a CSRF token and a
        request from this site. The server records sign-ins, password changes,
        learner changes, mark changes, payments and notices in an append-only
        audit log that the school admin can read.
      </p>

      <h2>Who can see what</h2>
      <p>
        The server checks the school and the role on every request, not only in
        the browser. Admins see the whole school, teachers see the learners in
        the classes they teach, learners see their own records, and parents see
        only their linked learners. A record from another school or another
        class is not found.
      </p>

      <h2>Export and deletion</h2>
      <p>
        A school can export its data and can ask us to delete a workspace. Email{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> from the admin
        address on the account.
      </p>

      <h2>What we do not claim</h2>
      <p>
        We do not claim a certification, an audit or a guaranteed backup
        schedule on this page. Keep your own copy of records you cannot lose.
        If you need a specific control for your school, ask us and we will tell
        you what is in place.
      </p>

      <h2>Report a problem</h2>
      <p>
        Found a security problem? Email{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> and we will reply.
      </p>
    </Shell>
  );
}

export default function Legal({ page }) {
  if (page === 'terms') return <Terms />;
  if (page === 'security') return <Security />;
  return <Privacy />;
}
