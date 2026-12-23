import { Component, type ReactNode } from 'react';

/** Bila satu layar gagal tampil, pengguna tetap punya jalan keluar, bukan halaman kosong. Data tidak tersentuh. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="screen" role="alert">
        <div className="empty card">
          <h2>Layar ini gagal dibuka</h2>
          <p>Datamu tetap tersimpan. Muat ulang aplikasi, atau buka menu lain dulu.</p>
          <button className="btn primary" onClick={() => location.reload()}>Muat ulang</button>
        </div>
      </section>
    );
  }
}
