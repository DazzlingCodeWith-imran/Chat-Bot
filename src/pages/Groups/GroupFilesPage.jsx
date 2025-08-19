import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Container, Row, Col, Card, Table, Button, Form, Spinner, Alert } from 'react-bootstrap';
import axios from 'axios';
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://chatsupport.fskindia.com';

const GroupFilesPage = () => {
  const navigate = useNavigate();
  const { groupId } = useParams();
  const [files, setFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [downloadingFiles, setDownloadingFiles] = useState({});
  const token = localStorage.getItem('accessToken');

  const handleApiError = (err, navigate) => {
    if (err.code === 'ERR_NETWORK') {
      return 'Network error: Unable to connect to the server. Please check your connection or try again later.';
    }
    if (err.response?.status === 401) {
      localStorage.removeItem('accessToken');
      navigate('/auth-login');
      return 'Session expired. Please log in again.';
    }
    if (err.response?.status === 404) {
      return 'File upload endpoint not found. Please verify the server configuration or contact support.';
    }
    if (err.response?.status === 422) {
      const details = err.response.data.detail;
      if (Array.isArray(details)) {
        return details.map(e => e.msg).join(', ');
      }
      return 'Invalid group ID or input.';
    }
    return err.response?.data?.detail || err.message || 'An unexpected error occurred.';
  };

  const formatTimestamp = (timestamp) => {
    if (!timestamp) return 'N/A';
    try {
      const date = new Date(timestamp);
      if (isNaN(date.getTime())) return 'Invalid Date';
      return date.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
    } catch {
      return 'N/A';
    }
  };

  const getFilenameFromUrl = (url) => {
    if (!url || typeof url !== 'string') return 'Unknown';
    try {
      const parts = url.split('/');
      return parts[parts.length - 1] || 'Unknown';
    } catch {
      return 'Unknown';
    }
  };

  const fetchFiles = async () => {
    if (!groupId || isNaN(groupId)) {
      setError('Invalid group ID.');
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      console.log('Fetching files for groupId:', groupId, 'URL:', `${BASE_URL}/groups/${groupId}/messages`);
      const response = await axios.get(`${BASE_URL}/groups/${groupId}/messages`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });
      console.log('Fetch Files Response:', response.data);
      if (!Array.isArray(response.data)) {
        setFiles([]);
        setError('Unexpected response format from server.');
        return;
      }
      const fileMessages = response.data
        .filter(msg => msg.message_type === 'file' && msg.attachment)
        .map(msg => ({
          id: msg.id || msg.timestamp || `temp-${Date.now()}`,
          filename: getFilenameFromUrl(msg.attachment),
          uploaded_at: msg.timestamp,
          attachment: msg.attachment,
        }));
      setFiles(fileMessages);
      setError(null);
    } catch (err) {
      setError(handleApiError(err, navigate));
      setFiles([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) {
      setError('No authentication token found. Please log in.');
      navigate('/auth-login');
      return;
    }

    fetchFiles();
  }, [navigate, token, groupId]);

  const handleDownloadFile = async (file) => {
    if (!file.filename || !file.attachment) {
      setError('Invalid file data.');
      return;
    }

    try {
      setDownloadingFiles(prev => ({ ...prev, [file.id]: true }));
      console.log('Downloading file:', file.filename, 'URL:', `${BASE_URL}/groups/upload-files/${file.filename}`);
      const response = await axios.get(`${BASE_URL}/groups/upload-files/${file.filename}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        responseType: 'blob',
      });

      const contentType = response.headers['content-type'];
      const allowedTypes = [
        'image/jpeg', 'image/png', 'application/pdf',
        'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ];
      if (!allowedTypes.includes(contentType)) {
        throw new Error('Unsupported file type received.');
      }

      const url = window.URL.createObjectURL(new Blob([response.data], { type: contentType }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', file.filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      setError(null);
    } catch (err) {
      setError(handleApiError(err, navigate));
    } finally {
      setDownloadingFiles(prev => ({ ...prev, [file.id]: false }));
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    const allowedFormats = [
      'image/jpeg', 'image/png', 'application/pdf',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        setError('File size exceeds 5MB limit.');
        setSelectedFile(null);
        return;
      }
      if (!allowedFormats.includes(file.type)) {
        setError('Invalid file format. Allowed formats: jpg, jpeg, png, pdf, doc, docx.');
        setSelectedFile(null);
        return;
      }
      setSelectedFile(file);
      setError(null);
    } else {
      setSelectedFile(null);
    }
  };

  const handleUploadFile = async () => {
    if (!selectedFile) {
      setError('Please select a file to upload.');
      return;
    }

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('groupId', groupId);

    try {
      setUploading(true);
      const uploadUrl = `${BASE_URL}/groups/${groupId}/upload-files/`.replace(/\/+$/, '');
      console.log('Uploading file to:', uploadUrl);
      console.log('FormData:', { file: selectedFile.name, groupId });
      const response = await axios.post(uploadUrl, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data',
        },
      });
      console.log('Upload Response:', response.data);
      setSuccessMessage('File uploaded successfully!');
      setError(null);
      setSelectedFile(null);
      setTimeout(() => setSuccessMessage(null), 5000);
      fetchFiles();
    } catch (err) {
      setError(handleApiError(err, navigate));
    } finally {
      setUploading(false);
    }
  };

  const handleBack = () => {
    navigate('/groups');
  };

  if (loading) {
    return (
      <Container className="my-5 d-flex justify-content-center align-items-center" style={{ minHeight: '80vh' }}>
        <div className="text-center">
          <Spinner animation="border" variant="primary" style={{ width: '3rem', height: '3rem' }} />
          <p className="mt-3 text-muted">Loading files...</p>
        </div>
      </Container>
    );
  }

  return (
    <Container fluid className="px-lg-5 px-md-3 my-5">
      <Row>
        <Col>
          <div className="d-flex justify-content-between align-items-center mb-4 mt-5">
            <div>
              <h4 className="fw-bold text-primary mb-0">Group Files</h4>
              <p className="text-muted">Files for Group ID: {groupId}</p>
            </div>
            <Button
              variant="outline-secondary"
              onClick={handleBack}
              aria-label="Back to groups"
            >
              <i className="bi bi-arrow-left me-1" aria-hidden="true"></i> Back to Groups
            </Button>
          </div>

          <Card className="border-0 shadow-sm mb-4">
            <Card.Body>
              <h5 className="fw-bold mb-3">Upload File</h5>
              {error && (
                <Alert
                  variant="danger"
                  className="border-0 bg-danger bg-opacity-10"
                  onClose={() => setError(null)}
                  dismissible
                >
                  <i className="bi bi-exclamation-triangle-fill me-2" aria-hidden="true"></i>
                  {error}
                </Alert>
              )}
              {successMessage && (
                <Alert
                  variant="success"
                  className="border-0 bg-success bg-opacity-10"
                  onClose={() => setSuccessMessage(null)}
                  dismissible
                >
                  <i className="bi bi-check-circle-fill me-2" aria-hidden="true"></i>
                  {successMessage}
                </Alert>
              )}
              <Form>
                <Form.Group className="mb-3">
                  <Form.Label>Select File</Form.Label>
                  <Form.Control
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf,.doc,.docx"
                    onChange={handleFileChange}
                    disabled={uploading}
                    aria-label="Select a file to upload"
                  />
                  <Form.Text className="text-muted">
                    Max 5MB. Allowed formats: jpg, jpeg, png, pdf, doc, docx.
                  </Form.Text>
                </Form.Group>
                <Button
                  variant="primary"
                  onClick={handleUploadFile}
                  disabled={uploading || !selectedFile}
                  aria-label="Upload selected file"
                >
                  {uploading ? (
                    <>
                      <Spinner
                        as="span"
                        animation="border"
                        size="sm"
                        role="status"
                        aria-hidden="true"
                        className="me-2"
                      />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <i className="bi bi-upload me-1" aria-hidden="true"></i> Upload File
                    </>
                  )}
                </Button>
              </Form>
            </Card.Body>
          </Card>

          <Card className="border-0 shadow-sm">
            <Card.Body>
              <span className="text-muted d-block mb-3">Uploaded Files</span>
              <div className="table-responsive rounded border">
                <Table hover className="mb-0">
                  <thead className="bg-light">
                    <tr>
                      <th className="text-nowrap ps-4">ID</th>
                      <th className="text-nowrap">Filename</th>
                      <th className="text-nowrap">Uploaded At</th>
                      <th className="text-nowrap text-end pe-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {files.length > 0 ? (
                      files.map((file) => (
                        <tr key={file.id}>
                          <td className="fw-semibold ps-4">#{file.id}</td>
                          <td>
                            <div className="d-flex align-items-center">
                              <div className="bg-primary bg-opacity-10 p-2 rounded me-3">
                                <i className="bi bi-file-earmark-fill text-primary" aria-hidden="true"></i>
                              </div>
                              <span className="fw-medium">{file.filename}</span>
                            </div>
                          </td>
                          <td>{formatTimestamp(file.uploaded_at)}</td>
                          <td className="text-end pe-4">
                            <Button
                              variant="outline-primary"
                              size="sm"
                              onClick={() => handleDownloadFile(file)}
                              className="px-3"
                              disabled={downloadingFiles[file.id]}
                              title={`Download ${file.filename}`}
                              aria-label={`Download ${file.filename}`}
                            >
                              {downloadingFiles[file.id] ? (
                                <>
                                  <Spinner
                                    as="span"
                                    animation="border"
                                    size="sm"
                                    role="status"
                                    aria-hidden="true"
                                    className="me-2"
                                  />
                                  Downloading...
                                </>
                              ) : (
                                <>
                                  <i className="bi bi-download me-1" aria-hidden="true"></i> Download
                                </>
                              )}
                            </Button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="4" className="text-center py-5">
                          <div className="py-4">
                            <i className="bi bi-file-earmark-x text-muted fs-1 opacity-75" aria-hidden="true"></i>
                            <p className="mt-3 text-muted fs-5">No files in this group.</p>
                            <div className="d-flex justify-content-center gap-2">
                              <Button
                                variant="outline-secondary"
                                size="sm"
                                onClick={handleBack}
                                aria-label="Back to groups"
                              >
                                Back to Groups
                              </Button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </Table>
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </Container>
  );
};

export default GroupFilesPage;