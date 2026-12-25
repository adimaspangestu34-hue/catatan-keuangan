create table if not exists public.transaksi (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tanggal date not null,
  jenis text not null check (jenis in ('pemasukan','pengeluaran')),
  kategori text not null,
  nominal bigint not null check (nominal > 0),
  keterangan text not null default '',
  created_at timestamptz not null default now()
);
alter table public.transaksi enable row level security;
create policy "milik sendiri" on public.transaksi for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.transaksi to authenticated;
