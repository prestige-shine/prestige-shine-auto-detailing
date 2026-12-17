import { createContext, useContext, useState, type ReactNode } from "react";
import { LeadQualificationDialog } from "@/components/aurexo/LeadQualificationDialog";
import type { ChristmasCeramicPromotionQuoteContext } from "@/lib/christmas-ceramic-promotion";

type LeadDialogPreset = {
  serviceKey?: string;
  addonKeys?: string[];
  promotion?: ChristmasCeramicPromotionQuoteContext;
};
type Ctx = {
  open: (preset?: LeadDialogPreset) => void;
  close: () => void;
};
const LeadDialogCtx = createContext<Ctx>({ open: () => {}, close: () => {} });

export function LeadDialogProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [preset, setPreset] = useState<LeadDialogPreset | undefined>(undefined);

  return (
    <LeadDialogCtx.Provider
      value={{
        open: (p) => {
          setPreset(p);
          setIsOpen(true);
        },
        close: () => setIsOpen(false),
      }}
    >
      {children}
      <LeadQualificationDialog
        open={isOpen}
        onClose={() => setIsOpen(false)}
        presetServiceKey={preset?.serviceKey}
        presetAddonKeys={preset?.addonKeys}
        promotion={preset?.promotion}
      />
    </LeadDialogCtx.Provider>
  );
}

export function useLeadDialog() {
  return useContext(LeadDialogCtx);
}