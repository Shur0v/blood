import RecoveryCenter from '@/src/components/RecoveryCenter';

export default function DatabasePage() {
  return (
    <main className="space-y-5">
      <header>
        <h1 className="text-3xl font-semibold">Database</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Download a single encrypted .bloodnet file containing the PostgreSQL database,
          BloodNet-managed uploads and the key needed to reopen your private documents.
          Use Upload &amp; inspect on a prepared BloodNet installation to restore a snapshot.
        </p>
      </header>
      <RecoveryCenter />
    </main>
  );
}
