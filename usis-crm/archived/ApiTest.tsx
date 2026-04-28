import React, { useEffect, useState } from 'react';

const ApiTest = () => {
  const [status, setStatus] = useState('Testing...');
  const [results, setResults] = useState<any[]>([]);

  useEffect(() => {
    const testApi = async () => {
      const testResults: any[] = [];
      
      try {
        // Test 1: Login
        testResults.push({ test: 'Login', status: 'Testing...', data: null });
        setResults([...testResults]);
        
        const loginResponse = await fetch('http://localhost:3001/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            username: 'admin',
            password: 'admin123'
          })
        });

        if (loginResponse.ok) {
          const loginData = await loginResponse.json();
          testResults[0] = { test: 'Login', status: 'SUCCESS', data: loginData };
          setResults([...testResults]);

          // Test 2: Drawings API
          testResults.push({ test: 'Drawings API', status: 'Testing...', data: null });
          setResults([...testResults]);

          const drawingsResponse = await fetch('http://localhost:3001/api/drawings/1', {
            headers: {
              'Authorization': `Bearer ${loginData.token}`
            }
          });

          if (drawingsResponse.ok) {
            const drawingsData = await drawingsResponse.json();
            testResults[1] = { test: 'Drawings API', status: 'SUCCESS', data: drawingsData };
            setResults([...testResults]);

            // Test 3: PDF Serving
            if (drawingsData['1'] && drawingsData['1'][0]) {
              testResults.push({ test: 'PDF Serving', status: 'Testing...', data: null });
              setResults([...testResults]);

              const pdfResponse = await fetch(`http://localhost:3001/api/drawings/view/${drawingsData['1'][0].id}`, {
                headers: {
                  'Authorization': `Bearer ${loginData.token}`
                }
              });

              testResults[2] = { 
                test: 'PDF Serving', 
                status: pdfResponse.ok ? 'SUCCESS' : 'FAILED', 
                data: { 
                  status: pdfResponse.status, 
                  contentType: pdfResponse.headers.get('content-type'),
                  contentLength: pdfResponse.headers.get('content-length')
                }
              };
              setResults([...testResults]);
            }
          } else {
            testResults[1] = { test: 'Drawings API', status: 'FAILED', data: { status: drawingsResponse.status } };
            setResults([...testResults]);
          }
        } else {
          testResults[0] = { test: 'Login', status: 'FAILED', data: { status: loginResponse.status } };
          setResults([...testResults]);
        }

        setStatus('Testing complete');
      } catch (error) {
        setStatus(`Error: ${error}`);
        console.error('API Test Error:', error);
      }
    };

    testApi();
  }, []);

  return (
    <div style={{ padding: '20px', fontFamily: 'Arial, sans-serif' }}>
      <h2>API Connectivity Test</h2>
      <p><strong>Status:</strong> {status}</p>
      
      <div style={{ marginTop: '20px' }}>
        {results.map((result, index) => (
          <div key={index} style={{ 
            margin: '10px 0', 
            padding: '10px', 
            border: '1px solid #ccc',
            backgroundColor: result.status === 'SUCCESS' ? '#d4edda' : 
                            result.status === 'FAILED' ? '#f8d7da' : '#fff3cd'
          }}>
            <h3>{result.test}</h3>
            <p><strong>Status:</strong> {result.status}</p>
            {result.data && (
              <pre style={{ fontSize: '12px', overflow: 'auto' }}>
                {JSON.stringify(result.data, null, 2)}
              </pre>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default ApiTest;
