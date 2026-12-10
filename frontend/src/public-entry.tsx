import App from './App';
import './styles.css';
import './brand.css';
import './App.css';
import './external-auth.css';
import { HelpCenter } from './help-center';
import { LegalBoundary, LegalHelpEntry } from './LegalPages';
export default function PublicEntry() { return <LegalBoundary><HelpCenter><LegalHelpEntry /><App /></HelpCenter></LegalBoundary>; }
