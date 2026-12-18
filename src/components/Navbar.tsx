import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { user, unreadTotal, wishlistIds, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (path: string) =>
    location.pathname === path
      ? 'text-[#0F2922] font-semibold underline underline-offset-8 decoration-2'
      : 'text-slate-600 hover:text-slate-950 transition-colors';

  const handlePrimaryAction = () => {
    setMobileOpen(false);
    if (user) {
      logout();
      navigate('/');
    } else {
      navigate('/auth');
    }
  };

  const navLinks = [
    { to: '/', label: 'Explore' },
    {
      to: user?.role === 'tenant' ? '/tenant' : '/auth?role=tenant',
      label:
        user?.role === 'tenant' && wishlistIds.size > 0
          ? `Saved (${wishlistIds.size})`
          : 'Saved',
    },
    {
      to: user && user.role !== 'admin' ? '/messages' : '/auth?role=tenant',
      label: unreadTotal > 0 ? `Messages (${unreadTotal})` : 'Messages',
    },
    {
      to: user?.role === 'owner' ? '/owner' : '/auth?role=owner',
      label: 'Owner Portal',
    },
    {
      to: user?.role === 'admin' ? '/admin' : '/auth?role=admin',
      label: 'Admin',
    },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-[#FAF9F7]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-element Brand Wordmark */}
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="font-display text-xl font-bold tracking-tight text-[#0F2922] whitespace-nowrap shrink-0"
        >
          RentNest
        </Link>

        {/* Zone 2: Concise single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
          {navLinks.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              className={`whitespace-nowrap shrink-0 ${isActive(item.to.split('?')[0])}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {user && (
            <Link
              to={
                user.role === 'admin'
                  ? '/admin'
                  : user.role === 'owner'
                    ? '/owner'
                    : '/tenant'
              }
              className="hidden sm:inline-block max-w-[160px] truncate text-sm font-medium text-slate-700 hover:text-slate-950"
            >
              {user.name}
            </Link>
          )}
          <button
            type="button"
            onClick={handlePrimaryAction}
            className="min-h-[40px] rounded-lg bg-[#0F2922] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#173d33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F2922] whitespace-nowrap shrink-0"
          >
            {user ? 'Sign Out' : 'Sign In'}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {navLinks.map((item) => (
              <Link
                key={item.label}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
