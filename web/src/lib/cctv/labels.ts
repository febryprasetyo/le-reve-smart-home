// Nama label Frigate dalam Bahasa Indonesia; label lain ditampilkan apa adanya.

export const LABELS: Record<string, string> = {
  person: "Orang",
  face: "Wajah",
  car: "Mobil",
  motorcycle: "Motor",
  bicycle: "Sepeda",
  truck: "Truk",
  bus: "Bus",
  license_plate: "Plat nomor",
  package: "Paket",
  dog: "Anjing",
  cat: "Kucing",
  bird: "Burung",
};

export const labelName = (label: string) => LABELS[label] ?? label;
