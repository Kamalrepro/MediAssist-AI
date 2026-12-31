// Test-only stand-in for the Overpass API (the sandbox cannot reach the real one). Fixture names say "Sample".
import http from "node:http";
const elements = [
  { type: "node", id: 101, lat: 22.5735, lon: 88.3645, tags: { amenity: "doctors", name: "Sample Heart Clinic", "healthcare:speciality": "cardiology", phone: "+91 00000 00001", website: "https://clinic.example/book" } },
  { type: "node", id: 102, lat: 22.5790, lon: 88.3700, tags: { amenity: "clinic", name: "Sample Family Clinic", "healthcare:speciality": "general" } },
  { type: "way", id: 103, center: { lat: 22.5750, lon: 88.3600 }, tags: { amenity: "hospital", name: "Sample General Hospital", phone: "+91 00000 00003" } },
];
http.createServer((req, res) => { req.resume(); req.on("end", () => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ elements })); }); }).listen(8099, () => console.log("mock overpass on 8099"));
