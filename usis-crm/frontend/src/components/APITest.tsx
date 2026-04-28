// Quick test to verify API is working
const testAPI = async () => {
  try {
    console.log('Testing API call from frontend...');
    const response = await fetch('/api/projects?limit=5');
    const data = await response.json();
    console.log('API Response:', data);
    console.log(`Got ${data.count} projects, ${data.total} total`);
    console.log('First project:', data.data[0]);
  } catch (err) {
    console.error('API Error:', err);
  }
};

// Run the test
testAPI();
