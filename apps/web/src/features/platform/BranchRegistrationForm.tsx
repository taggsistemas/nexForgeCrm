import { useEffect, useState, type FormEvent } from 'react';
import { maskTaxId } from '../../../../../packages/contracts/src/customer';

type Matrix = { id: string; name: string; taxId: string };
type Props = {
  busy: boolean;
  error: string;
  searchMatrices: (search: string, signal: AbortSignal) => Promise<{ items: Matrix[] }>;
  onSubmit: (matrix: Matrix, fields: FormData) => void;
};

export function BranchRegistrationForm({ busy, error, searchMatrices, onSubmit }: Props) {
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Matrix[]>([]);
  const [selected, setSelected] = useState<Matrix | null>(null);
  const [status, setStatus] = useState('');
  const [taxId, setTaxId] = useState('');

  useEffect(() => {
    const query = search.trim();
    if (query.length < 2 || selected) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { items } = await searchMatrices(query, controller.signal);
        if (controller.signal.aborted) return;
        setResults(items);
        setStatus(items.length ? '' : 'Nenhuma matriz encontrada.');
      } catch {
        if (!controller.signal.aborted) setStatus('Não foi possível consultar as matrizes.');
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, selected, searchMatrices]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selected && !busy) onSubmit(selected, new FormData(event.currentTarget));
  }

  return <form className="master-registration" onSubmit={submit}>
    <fieldset disabled={busy}>
      <legend>Vínculo com a matriz</legend>
      <label>Buscar matriz por CNPJ ou nome
        <input value={search} maxLength={80} autoComplete="off" onChange={event => {
          const value = event.target.value;
          setSearch(value);
          setSelected(null);
          setResults([]);
          setStatus(value.trim().length >= 2 ? 'Buscando matrizes...' : '');
        }} />
      </label>
      {selected ? <p>Matriz selecionada: <strong>{selected.name}</strong> · {maskTaxId(selected.taxId, 'CNPJ')}</p> :
        results.length > 0 && <ul aria-label="Matrizes encontradas">
          {results.map(matrix => <li key={matrix.id}>
            <button type="button" className="master-outline" onClick={() => setSelected(matrix)}>
              {matrix.name} · {maskTaxId(matrix.taxId, 'CNPJ')}
            </button>
          </li>)}
        </ul>}
      <p role="status">{status || (!selected && search.trim().length < 2 ? 'Digite pelo menos dois caracteres.' : '')}</p>
    </fieldset>
    <fieldset disabled={busy}>
      <legend>Dados da filial</legend>
      <div className="master-grid">
        <label>Nome fantasia<input name="name" required maxLength={160} /></label>
        <label>Razão social<input name="companyName" required maxLength={160} /></label>
        <label>CNPJ da filial<input name="taxId" required value={taxId} maxLength={18} inputMode="numeric"
          onChange={event => setTaxId(maskTaxId(event.target.value, 'CNPJ'))} placeholder="00.000.000/0000-00" /></label>
      </div>
    </fieldset>
    {error && <p role="alert" className="master-feedback master-error">{error}</p>}
    <div className="master-registration-actions">
      <button type="submit" disabled={busy || !selected}>{busy ? 'Cadastrando...' : 'Cadastrar filial'}</button>
    </div>
  </form>;
}
