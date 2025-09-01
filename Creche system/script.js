// Save registration to localStorage
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("registerForm");
  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();

      const name = document.getElementById("childName").value.trim();
      const age = document.getElementById("age").value;
      const gender = document.querySelector("input[name='gender']:checked").value;
      const contact = document.getElementById("parentContact").value.trim();

      if (!name || !age || !gender || !contact) {
        alert("Please fill in all fields!");
        return;
      }

      let price = 0;
      if (age <= 3) price = 1000;
      else if (age <= 5) price = 1200;
      else price = 1500;

      const child = { name, age, gender, contact, price };

      let records = JSON.parse(localStorage.getItem("children")) || [];
      records.push(child);
      localStorage.setItem("children", JSON.stringify(records));

      alert("Registration successful!");
      form.reset();
    });
  }

  // Load data in Admin Panel
  const tableBody = document.querySelector("#recordsTable tbody");
  if (tableBody) {
    const records = JSON.parse(localStorage.getItem("children")) || [];
    tableBody.innerHTML = records.map(c => `
      <tr>
        <td>${c.name}</td>
        <td>${c.age}</td>
        <td>${c.gender}</td>
        <td>${c.contact}</td>
        <td>R${c.price}</td>
      </tr>
    `).join("");
  }
});
