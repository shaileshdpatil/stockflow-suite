"use client";

import { useActionState, useState } from "react";
import {
  transitionOrderAction,
  type OrderActionState,
} from "@/app/orders/actions";
import { Button } from "@/components/ui/button";
import type { OrderStatus } from "@/models/Order";
import type { Role } from "@/models/User";
import styles from "@/app/orders/orders.module.scss";

interface OrderActionsPanelProps {
  orderId: string;
  status: OrderStatus;
  role: Role;
}

const initialState: OrderActionState = { error: null, success: null };

interface ActionOption {
  targetStatus: Exclude<OrderStatus, "DRAFT">;
  label: string;
  variant: "default" | "outline" | "destructive";
}

function getAvailableActions(status: OrderStatus, role: Role): ActionOption[] {
  const actions: ActionOption[] = [];

  if (role === "SALES" && status === "DRAFT") {
    actions.push({
      targetStatus: "SUBMITTED",
      label: "Submit Order",
      variant: "default",
    });
  }

  if (role === "ADMIN") {
    if (status === "SUBMITTED") {
      actions.push({
        targetStatus: "APPROVED",
        label: "Approve Order",
        variant: "default",
      });
      actions.push({
        targetStatus: "REJECTED",
        label: "Reject Order",
        variant: "destructive",
      });
    }
    if (
      status === "DRAFT" ||
      status === "SUBMITTED" ||
      status === "APPROVED" ||
      status === "PACKED"
    ) {
      actions.push({
        targetStatus: "CANCELLED",
        label: "Cancel Order",
        variant: "outline",
      });
    }
  }

  if (role === "WAREHOUSE") {
    if (status === "APPROVED") {
      actions.push({
        targetStatus: "PACKED",
        label: "Mark Packed",
        variant: "default",
      });
    }
    if (status === "PACKED") {
      actions.push({
        targetStatus: "DISPATCHED",
        label: "Dispatch Order",
        variant: "default",
      });
    }
    if (status === "DISPATCHED") {
      actions.push({
        targetStatus: "DELIVERED",
        label: "Mark Delivered",
        variant: "default",
      });
    }
  }

  return actions;
}

export function OrderActionsPanel({
  orderId,
  status,
  role,
}: OrderActionsPanelProps) {
  const [note, setNote] = useState("");
  const [state, formAction, isPending] = useActionState(
    transitionOrderAction,
    initialState
  );

  const actions = getAvailableActions(status, role);

  return (
    <section className={styles.panelCard} aria-label="Order actions">
      <h3>Actions</h3>

      {state.error ? (
        <p role="alert" className={styles.errorBanner}>
          {state.error}
        </p>
      ) : null}
      {state.success ? (
        <p className={styles.successBanner}>{state.success}</p>
      ) : null}

      {actions.length === 0 ? (
        <p className="text-sm text-muted-foreground m-0">
          No actions available for your role ({role}) in {status} status.
        </p>
      ) : (
        <form action={formAction}>
          <input type="hidden" name="orderId" value={orderId} />
          <div className={styles.field}>
            <label htmlFor="action-note">Note (optional)</label>
            <input
              id="action-note"
              name="note"
              className={styles.fieldInput}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add a note for the timeline"
            />
          </div>

          <div className={styles.formFooter}>
            {actions.map((action) => (
              <Button
                key={action.targetStatus}
                type="submit"
                name="targetStatus"
                value={action.targetStatus}
                variant={action.variant}
                size="sm"
                disabled={isPending}
              >
                {isPending ? "Processing..." : action.label}
              </Button>
            ))}
          </div>
        </form>
      )}
    </section>
  );
}
