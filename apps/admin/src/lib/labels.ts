/** Words staff see for status codes. The codes stay in the database and URLs. */
const LABELS: Record<string, string> = {
  // sarees
  draft: "Draft", coming_soon: "Coming soon", available: "Available", reserved: "Reserved", sold: "Sold", returned: "Returned", withdrawn: "Hidden",
  // orders
  pending_payment: "Awaiting payment", paid: "Paid", packed: "Packed", shipped: "Shipped", delivered: "Delivered", completed: "Completed",
  cancelled: "Cancelled", expired: "Expired", return_requested: "Return requested", return_approved: "Return approved",
  return_received: "Return received", refunded: "Refunded", return_declined: "Return declined",
  // enquiries and reviews
  new: "New", replied: "Replied", closed: "Closed", pending: "To check", published: "Published", hidden: "Hidden",
};

export const label = (code: string): string => LABELS[code] ?? code.replaceAll("_", " ");
