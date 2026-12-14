// Settings for the Re-Plxst app. Products, events and all customer data live in the PostgreSQL database, through the API in /backend.
window.REPLXST_CONFIG = {
  brand: "Re-Plxst",
  tagline: "Recollect · Reimagine · Recreate",

  // Address of the Re-Plxst API (the backend folder). On this computer it runs at localhost:4100.
  // After you put the API online (Render), replace "" with its address, e.g. "https://replxst-api.onrender.com".
  apiUrl: ["localhost", "127.0.0.1"].includes(location.hostname) ? "http://localhost:4100" : "https://replxst-api.onrender.com",

  whatsapp: "923000000000",         // replace with your WhatsApp Business number (country code, no +)

  // Where customers pay for paid workshops. Replace with YOUR real details. Leave a number empty ("") to hide that option.
  payments: {
    jazzcash:  { number: "0300 0000000", name: "Re-Plxst" },
    easypaisa: { number: "0300 0000000", name: "Re-Plxst" },
    bank:      { bank: "", title: "", iban: "" }      // e.g. bank: "Meezan Bank", title: "Re-Plxst", iban: "PK00MEZN0000000000000000"
  },
  freePickupKm: 5,
  stampsForReward: 5,               // must match STAMPS_FOR_REWARD in backend/src/routes/me.ts
  karachi: [24.8607, 67.0011]
};

// Choices shown in the forms
window.REPLXST_SEED = {
  accepted: [
    { id: "caps", label: "Bottle caps" },
    { id: "bottles", label: "Bottles and containers" },
    { id: "tubs", label: "Food tubs and lids" },
    { id: "bags", label: "Bags and wrappers" },
    { id: "other", label: "Other pre-loved items" }
  ],
  notAccepted: ["PVC pipes or wrappers", "Dirty or oily items", "Styrofoam"],
  timeSlots: ["9 am – 12 pm", "12 pm – 3 pm", "3 pm – 6 pm"],
  weights: ["Less than 1 kg", "1 – 2 kg", "2 – 5 kg", "More than 5 kg"]
};
