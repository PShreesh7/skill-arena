import { useLocation, Link } from "react-router-dom";
import { useEffect } from "react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="glass-card gradient-border max-w-md w-full p-8 text-center">
        <h1 className="mb-3 font-display text-5xl font-bold text-primary">404</h1>
        <p className="mb-6 text-base text-muted-foreground">Oops! That arena route does not exist.</p>
        <Link to="/" className="inline-flex items-center justify-center rounded-sm bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors">
          Return to Home
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
