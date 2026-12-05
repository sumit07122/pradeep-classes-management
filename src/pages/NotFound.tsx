import React from "react";
import { Link } from "react-router-dom";
import { Home, LogIn, SearchX } from "lucide-react";
import { SeoHead } from "../components/common/SeoHead";

export const NotFound: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#f5f7fb] flex items-center justify-center p-6">
      <SeoHead
        title="Page Not Found | Pradeep Classes"
        robots="noindex, nofollow"
      />
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-[#102f50]/10 text-[#102f50] flex items-center justify-center mx-auto">
          <SearchX size={28} />
        </div>
        <div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-600">
            Error 404
          </div>
          <h1 className="text-2xl font-extrabold text-[#102f50] mt-1 font-['Manrope']">
            Page Not Found
          </h1>
          <p className="text-xs text-slate-500 mt-2 leading-relaxed">
            The page you requested does not exist or may have moved.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#102f50] hover:bg-[#16466f] text-white text-xs font-bold transition"
          >
            <Home size={14} />
            Go to Home
          </Link>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition"
          >
            <LogIn size={14} />
            Portal Login
          </Link>
        </div>
      </div>
    </div>
  );
};
