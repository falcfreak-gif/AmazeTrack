import React, { useState } from 'react';
import { ALL_COUNTRIES, CountryInfo } from '@/src/utils/countryUtils';
import { CountryFlag } from '@/src/components/ui/CountryFlag';
import { X, Search, Check, Globe } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface CountryPickerModalProps {
  isOpen: boolean;
  currentCountry?: string;
  onClose: () => void;
  onSelect: (country: CountryInfo) => void;
}

export const CountryPickerModal: React.FC<CountryPickerModalProps> = ({
  isOpen,
  currentCountry,
  onClose,
  onSelect
}) => {
  const [search, setSearch] = useState('');

  if (!isOpen) return null;

  const currentUpper = (currentCountry || 'US').toUpperCase();

  const filtered = ALL_COUNTRIES.filter(c => 
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.code.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="relative bg-[#141414] border border-[#262626] text-white rounded-2xl w-full max-w-md max-h-[85dvh] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="relative z-10 flex items-center justify-between px-5 py-4 border-b border-[#262626]">
            <div className="flex items-center space-x-2.5">
              <span className="w-8 h-8 rounded-full bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-white">
                <Globe size={16} strokeWidth={1.75} />
              </span>
              <h3 className="text-[16px] font-bold text-white">Select Your Country Flag</h3>
            </div>
            <button
              type="button"
              data-haptic="light"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X size={16} strokeWidth={1.75} />
            </button>
          </div>

          {/* Search bar */}
          <div className="relative z-10 p-4 border-b border-[#262626]">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#71717A]" size={16} strokeWidth={1.75} />
              <input
                type="text"
                placeholder="Search country or code..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 bg-[#1C1C1E] border border-[#262626] rounded-xl text-[14px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
                autoFocus
              />
            </div>
          </div>

          {/* Countries list */}
          <div className="relative z-10 overflow-y-auto flex-1 p-2.5 space-y-1 no-scrollbar">
            {filtered.length === 0 ? (
              <div className="p-6 text-center text-[#A1A1AA] text-[13px]">
                No countries found matching "{search}"
              </div>
            ) : (
              filtered.map((item) => {
                const isSelected = item.code.toUpperCase() === currentUpper;
                return (
                  <button
                    key={item.code}
                    type="button"
                    data-haptic="selection"
                    onClick={() => {
                      onSelect(item);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl transition-all text-left cursor-pointer ${
                      isSelected
                        ? 'bg-[#1C1C1E] border border-white text-white'
                        : 'hover:bg-[#1C1C1E] text-white border border-transparent'
                    }`}
                  >
                    <div className="flex items-center space-x-3">
                      <CountryFlag countryCode={item.code} size="md" />
                      <div>
                        <div className="text-[14px] font-semibold text-white flex items-center space-x-2">
                          <span>{item.name}</span>
                          <span className="text-[10px] font-mono text-[#A1A1AA] px-1.5 py-0.5 rounded bg-[#0A0A0A] border border-[#262626]">
                            {item.code}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isSelected && (
                      <span className="p-1 rounded-full bg-white text-[#0A0A0A]">
                        <Check size={14} strokeWidth={2.2} />
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Footer note */}
          <div className="relative z-10 px-5 py-3 border-t border-[#262626] bg-[#0A0A0A] text-[11px] text-[#A1A1AA] text-center">
            Your country flag will be displayed next to your athlete name in global standings.
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
