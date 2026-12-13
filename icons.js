const drawings = {
  cursor: '<path fill="white" stroke-width="1.3" d="M3 1v12l3-3 2 5 2-1-2-5h5Z"/>',
  party:
    '<path fill="#ffcf23" d="M1 15 5 4 12 11Z"/><path stroke="#ff4b36" stroke-width="2" d="m4 7 5 5m-6-2 3 3"/><path fill="#ff6ac2" d="M5 4Q9 3 12 11Q6 9 5 4Z"/><path stroke="#2164fe" d="M8 5V2H6M11 8h3V6h2"/><path stroke="#ff3344" d="M10 5l3-3M2 2v2"/><path stroke="#16c62c" d="M14 12v2M12 5h2"/>',
  material:
    '<path fill="#ffcd79" d="M1 9 3 4 7 1h5l3 3v4l-2 2H9l1 3-2 2H5Z"/><path stroke="#ff2344" stroke-width="2.6" d="M5 6h2"/><path stroke="#474aff" stroke-width="2.6" d="M9 4h2"/><path stroke="#18bc59" stroke-width="2.6" d="M11 7h2"/><path stroke="white" stroke-width="2.6" d="M4 10h2"/>',
  monitor:
    '<path fill="#d7d6dc" d="M1 1h14v12H1zM5 15h6"/><path fill="#0e1729" d="M2 2h12v9H2z"/><path stroke="#42fe56" d="M3 7h2l2-4 2 6 2-4 2 1"/>',
  physics:
    '<path fill="#cbd2ff" d="M7 2h2v12H7z"/><path fill="#ff5445" d="m8 7-4 5-3-2 3-5Z"/><circle cx="11" cy="5" r="4" fill="#ff3644"/><path stroke="white" d="M10 4h2"/><path stroke="#ffd529" d="M1 1v3M0 2h3M12 12h3"/>',
  wind: '<path stroke="#181830" stroke-width="1.5" d="M1 5h8c4 0 2-5 0-3L8 3M0 8h13c3 0 2-4 0-3M2 11h7c4 0 1 5-1 2"/>',
  rain: '<path fill="#eef7ff" d="M2 9 1 6 4 4 6 1h4l2 3 3 1v4Z"/><path stroke="#1172ef" stroke-width="2" d="M5 10l-2 4M9 10l-2 4M13 10l-2 4"/>',
  burst:
    '<path fill="#ffcb21" d="m7 0 2 5 5-3-2 5 4 2-5 1 1 5-5-4-4 4 1-5-4-2 5-2-2-4 4 3Z"/><path fill="#ff7739" stroke="none" d="m8 5 3 5H5Z"/>',
  fire: '<path fill="#ff4820" d="M4 15 1 11V7l3 2 1-5 2 1 2-5 5 8v4l-3 3Z"/><path stroke="none" fill="#ffef44" d="m5 14 1-5 2 2 2-5 1 6-1 2Z"/>',
  pause: '<path fill="#2653cd" d="M3 2h4v12H3zM10 2h4v12h-4z"/>',
  play: '<path fill="#31c759" d="m3 1 11 7-11 7Z"/>',
  bin: '<path fill="white" d="M3 5h10l-1 10H4Z"/><path fill="#aaaabb" d="M2 3h12v2H2zM6 1h4v2H6z"/><path d="M6 7v6M9 7v6"/>',
  camera:
    '<path fill="#a6a7ba" d="M1 4h4l1-2h4l1 2h4v10H1Z"/><circle fill="#61cdff" cx="8" cy="9" r="3"/><path stroke="white" d="M7 8h2M2 6h2"/>',
  eye: '<path fill="white" d="M0 8 5 3h6l5 5-5 5H5Z"/><circle cx="8" cy="8" r="3.5" fill="#508eff"/><circle cx="8" cy="8" r="1.5" fill="#13172a"/>',
  sound:
    '<path fill="#ffce37" d="M1 6h3l5-4v12l-5-4H1Z"/><path stroke-width="1.5" d="M11 5q3 3 0 6M13 2q5 6 0 12"/>',
  mute: '<path fill="#ccc" d="M1 6h3l5-4v12l-5-4H1Z"/><path stroke="red" d="m10 5 5 6m0-6-5 6"/>',
  full: '<path stroke-width="2" d="M2 6V2h4M10 2h4v4M2 10v4h4M10 14h4v-4"/>',
  push: '<path stroke-width="1.6" d="M1 7V2h5M2 2l5 5m2 2 5 5m-5 0h5V9M9 2h5v5m0-5L9 7M7 9l-5 5m0-5v5h5"/>',
  pull: '<path stroke-width="1.6" d="M2 2l4 4V2M6 6H2M14 2l-4 4V2m0 4h4M2 14l4-4v4m0-4H2m12 4-4-4v4m0-4h4"/>',
  swirl: '<path stroke-width="1.6" d="M7 14C-2 11 0 1 9 1c9 0 7 12 0 11-6-1-4-8 1-7q3 2-1 3"/>',
  close: '<path stroke-width="2.5" d="M3 3l10 10M13 3 3 13"/>',
  min: '<path stroke-width="3" d="M2 13h11"/>',
  max: '<path stroke-width="2" d="M2 3h12v10H2zM2 5h12"/>',
}
export const icon = (name) =>
  '<svg viewBox="0 0 16 16" fill="none" stroke="#17172b" aria-hidden="true">' + drawings[name] + '</svg>'
