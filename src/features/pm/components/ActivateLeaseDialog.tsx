import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useActivatePmLeaseMutation } from "@/features/pm/api/pmApi";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { getErrorMessage } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import type { Lease } from "@/types/pm";

/** For draft leases only. The backend checks the dates and the property's current lease; its message is shown. */
export default function ActivateLeaseDialog({ lease }: { lease: Lease }) {
  const { toast } = useToast();
  const [activateLease, activateState] = useActivatePmLeaseMutation();
  const [open, setOpen] = useState(false);

  const handleConfirm = async () => {
    try {
      await activateLease(lease.id).unwrap();
      toast({ title: "Active", description: "Lease is now active." });
      setOpen(false);
    } catch (e: unknown) {
      toast({ title: "Failed", description: getErrorMessage(e, "Could not make the lease active."), variant: "destructive" });
    }
  };

  return (
    <>
      <Button disabled={activateState.isLoading} onClick={() => setOpen(true)}>
        <CheckCircle2 className="mr-2 h-4 w-4" />
        Make active
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Make lease active</AlertDialogTitle>
            <AlertDialogDescription>
              This starts the lease for {lease.tenant_name || "the tenant"} ({formatDate(lease.start_date)} →{" "}
              {formatDate(lease.end_date)}). If the same tenant already has a current lease on this property, that lease
              is marked as renewed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={activateState.isLoading}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleConfirm();
              }}
              disabled={activateState.isLoading}
            >
              {activateState.isLoading ? "Making active…" : "Make active"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
