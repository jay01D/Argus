import { Link, Route, Routes } from "react-router-dom";
import HomePage from "@/pages/HomePage";
import RunPage from "@/pages/RunPage";
import RunsListPage from "@/pages/RunsListPage";

function App() {
  return (
    <div className="dark min-h-screen bg-background text-foreground">
      <header className="border-b border-border px-6 py-4 flex items-center justify-between">
        <Link to="/" className="text-2xl font-bold tracking-tight">
          Argus
        </Link>
        <nav className="flex gap-4 text-sm text-muted-foreground">
          <Link to="/" className="hover:text-foreground">
            New run
          </Link>
          <Link to="/runs" className="hover:text-foreground">
            History
          </Link>
        </nav>
      </header>
      <main className="px-6 py-8 max-w-6xl mx-auto">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/runs" element={<RunsListPage />} />
          <Route path="/runs/:runId" element={<RunPage />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
