import { Button } from "@/components/ui/button";

function App() {
  return (
    <div className="dark min-h-screen bg-background text-foreground flex items-center justify-center">
      <div className="text-center space-y-6">
        <h1 className="text-5xl font-bold tracking-tight">Argus</h1>
        <p className="text-muted-foreground">The 100-eyed watcher for your AI agents</p>
        <Button onClick={() => alert("agent runner coming soon")}>Start a run</Button>
      </div>
    </div>
  );
}

export default App;
