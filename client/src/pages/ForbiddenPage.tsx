import { Link } from 'react-router-dom';

export function ForbiddenPage() {
  return (
    <div className="space-y-4">
      <p className="text-sm font-medium text-slate-500">403</p>
      <h1 className="text-2xl font-semibold tracking-tight">Not allowed</h1>
      <p className="max-w-xl text-slate-600">
        Your account does not have permission to view this page.
      </p>
      <Link
        to="/"
        className="inline-block rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
      >
        Back to home
      </Link>
    </div>
  );
}
