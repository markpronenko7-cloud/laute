export default function ProductBrand({ name }) {
  return (
    <span className="product-brand">
      {name === 'LAUTE'
        ? <img src={import.meta.env.BASE_URL + 'laute-logo.png'} width="859" height="278" alt="LAUTE" />
        : name}
    </span>
  );
}
