import Link from "next/link";
import { Fragment } from "react";

export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav className="breadcrumb" aria-label="パンくずリスト">
      {items.map((item, i) => (
        <Fragment key={item.label}>
          {i > 0 && <span aria-hidden>／</span>}
          {item.href ? <Link href={item.href}>{item.label}</Link> : <span>{item.label}</span>}
        </Fragment>
      ))}
    </nav>
  );
}

export function PageHeader({
  crumbs,
  title,
  lead,
  children,
}: {
  crumbs: { label: string; href?: string }[];
  title: string;
  lead?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-header">
      <div className="container">
        <Breadcrumb items={crumbs} />
        <div className="page-header-row">
          <div>
            <h1 className="page-title">{title}</h1>
            {lead && <p className="page-lead">{lead}</p>}
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
