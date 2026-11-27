interface Delivery {
  contact_id: string;
  name: string;
  download_status: "pending" | "notified" | "downloaded";
}

interface DeliveryStatusProps {
  deliveries: Delivery[];
}

export function DeliveryStatus({ deliveries }: DeliveryStatusProps) {
  const downloaded = deliveries.filter((d) => d.download_status === "downloaded").length;

  return (
    <div className="space-y-2">
      <div className="text-sm text-gray-400">
        Delivered: {downloaded}/{deliveries.length}
      </div>
      {deliveries.map((d) => (
        <div key={d.contact_id} className="flex items-center gap-2 text-sm">
          <span
            className={`w-2 h-2 rounded-full ${
              d.download_status === "downloaded"
                ? "bg-green-400"
                : d.download_status === "notified"
                ? "bg-yellow-400"
                : "bg-gray-500"
            }`}
          />
          <span>{d.name}</span>
          <span className="text-gray-500">
            {d.download_status === "downloaded"
              ? "Received"
              : d.download_status === "notified"
              ? "Notified"
              : "Pending"}
          </span>
        </div>
      ))}
    </div>
  );
}
