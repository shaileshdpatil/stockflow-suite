"use client";

import { useActionState, useState } from "react";
import { Plus } from "lucide-react";
import {
  createCustomerAction,
  type OrderActionState,
} from "@/app/orders/actions";
import { Button } from "@/components/ui/button";
import styles from "@/app/orders/orders.module.scss";

const initialState: OrderActionState = { error: null, success: null };

export function CustomerForm() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");

  const [state, formAction, isPending] = useActionState(
    async (prev: OrderActionState, formData: FormData) => {
      const res = await createCustomerAction(prev, formData);
      if (res.success) {
        setCode("");
        setName("");
        setEmail("");
        setPhone("");
        setAddress("");
      }
      return res;
    },
    initialState
  );

  return (
    <>
      <div className="mb-4">
        <Button type="button" size="sm" onClick={() => setOpen((v) => !v)}>
          <Plus size={15} aria-hidden="true" />
          Add Customer
        </Button>
      </div>

      {open ? (
        <section className={styles.panelCard} aria-label="Add customer">
          <h3>New Retail Customer</h3>
          {state.error ? (
            <p role="alert" className={styles.errorBanner}>
              {state.error}
            </p>
          ) : null}
          {state.success ? (
            <p className={styles.successBanner}>{state.success}</p>
          ) : null}
          <form action={formAction}>
            <div className={styles.formGrid}>
              <div className={styles.field}>
                <label htmlFor="cust-code">Code</label>
                <input
                  id="cust-code"
                  name="code"
                  className={styles.fieldInput}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="ACM-CUST-011"
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="cust-name">Name</label>
                <input
                  id="cust-name"
                  name="name"
                  className={styles.fieldInput}
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Downtown Retail Store"
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="cust-email">Email</label>
                <input
                  id="cust-email"
                  name="email"
                  type="email"
                  className={styles.fieldInput}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="store@example.com"
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="cust-phone">Phone</label>
                <input
                  id="cust-phone"
                  name="phone"
                  className={styles.fieldInput}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="555-0199"
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="cust-address">Address</label>
                <input
                  id="cust-address"
                  name="address"
                  className={styles.fieldInput}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="250 Main Street"
                />
              </div>
            </div>
            <div className={styles.formFooter}>
              <Button type="submit" size="sm" disabled={isPending}>
                {isPending ? "Saving..." : "Save Customer"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        </section>
      ) : null}
    </>
  );
}
