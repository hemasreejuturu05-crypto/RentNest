import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-10 sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <div>
          <span className="font-display text-base font-bold text-[#0F2922]">RentNest</span>
          <p className="mt-1 text-sm text-slate-500">
            Verified residential, commercial, and land property marketplace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-sm text-slate-600">
          <Link to="/" className="hover:text-slate-950 transition-colors">
            Browse Properties
          </Link>
          <Link to="/auth?role=tenant" className="hover:text-slate-950 transition-colors">
            Tenant Portal
          </Link>
          <Link to="/auth?role=owner" className="hover:text-slate-950 transition-colors">
            Property Owner Portal
          </Link>
          <Link to="/auth?role=admin" className="hover:text-slate-950 transition-colors">
            Administrator
          </Link>
        </div>

        <div className="text-xs text-slate-400">
          © {new Date().getFullYear()} RentNest. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
