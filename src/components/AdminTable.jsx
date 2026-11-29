import React from 'react';

const textOf = node => React.Children.toArray(node).map(child =>
  typeof child === 'string' || typeof child === 'number' ? child
    : React.isValidElement(child) ? textOf(child.props.children) : '').join(' ').trim();

// Preserve table semantics and desktop columns; repeat their labels on mobile records.
export function AdminTable({ children, className = '', ...props }) {
  const sections = React.Children.toArray(children);
  const head = sections.find(section => section.type === 'thead');
  const headerRow = React.Children.toArray(head?.props.children).find(row => row.type === 'tr');
  const labels = React.Children.toArray(headerRow?.props.children).map(cell => textOf(cell.props?.children));
  return <table {...props} role="table" className={`${className} admin-table-stack`}>
    {sections.map(section => section.type !== 'tbody' ? section : React.cloneElement(section, {},
      React.Children.map(section.props.children, row => !React.isValidElement(row) || row.type !== 'tr' ? row
        : React.cloneElement(row, { role: 'row' }, React.Children.map(row.props.children, (cell, index) =>
          !React.isValidElement(cell) ? cell : React.cloneElement(cell, {
            role: 'cell', 'data-label': cell.props.colSpan ? undefined : labels[index] || 'Выбор',
          }))))))}
  </table>;
}
