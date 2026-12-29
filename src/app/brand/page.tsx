import Link from "next/link";
import { AurelleShowcase } from "@/components/brand/aurelle-showcase";
import { Button } from "@/components/ui/button";
import styles from "@/app/brand/brand.module.scss";

export default function BrandPage() {
  return (
    <div className={styles.brandPage}>
      <header className={styles.navBar}>
        <Link href="/brand" className={styles.brandMark}>
          Aurelle
        </Link>
        <nav className={styles.navActions} aria-label="Brand navigation">
          <a href="#formula" className={styles.navLink}>
            Formula
          </a>
          <a href="#ritual" className={styles.navLink}>
            Ritual
          </a>
          <Link href="/login" className={styles.staffLink}>
            Staff login
          </Link>
        </nav>
      </header>

      <main>
        <section className={styles.hero}>
          <div>
            <span className={styles.eyebrow}>Botanical Skincare</span>
            <h1 className={styles.heroTitle}>
              Quiet luxury for daily skin barrier care.
            </h1>
            <p className={styles.heroSubtitle}>
              Aurelle pairs clinically measured actives with cold-pressed
              botanicals in minimalist, refillable glass. Built for modern
              retailers and stocked across regional hubs.
            </p>
            <div className={styles.ctaRow}>
              <a href="#ritual">
                <Button type="button" size="lg">
                  Explore the Ritual
                </Button>
              </a>
              <Link href="/login">
                <Button type="button" variant="outline" size="lg">
                  Partner Sign In
                </Button>
              </Link>
            </div>
          </div>

          <aside
            id="formula"
            className={styles.heroPanel}
            aria-label="Signature formula"
          >
            <div className={styles.bottleLabel}>Signature Release</div>
            <h2 className={styles.bottleTitle}>Aurelle Barrier Complex</h2>
            <p className={styles.bottleDesc}>
              Fragrance-free, dermatologist-tested daily essentials formulated
              without silicones or synthetic dyes.
            </p>
            <div className={styles.notesGrid}>
              <div className={styles.noteItem}>
                <span>Key Active</span>
                <strong>5% Niacinamide</strong>
              </div>
              <div className={styles.noteItem}>
                <span>Lipid Base</span>
                <strong>Plant Squalane</strong>
              </div>
              <div className={styles.noteItem}>
                <span>Packaging</span>
                <strong>Refillable Glass</strong>
              </div>
              <div className={styles.noteItem}>
                <span>Origin</span>
                <strong>Small-Batch Lab</strong>
              </div>
            </div>
          </aside>
        </section>

        <AurelleShowcase />
      </main>

      <footer className={styles.footer}>
        Aurelle Skincare · Powered by StockFlow Suite
      </footer>
    </div>
  );
}
