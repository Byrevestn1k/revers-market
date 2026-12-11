import App from './App';
import './styles.css';
import './brand.css';
import './App.css';
import './external-auth.css';
import { HelpCenter } from './help-center';
import { LegalBoundary, LegalHelpEntry } from './LegalPages';
import { FeedbackPage } from './Feedback';
export default function PublicEntry() { if (window.location.pathname === '/feedback') return <FeedbackPage />; if (window.location.pathname === '/my/feedback') return <FeedbackPage mine />; return <LegalBoundary><HelpCenter><LegalHelpEntry /><App /></HelpCenter></LegalBoundary>; }
