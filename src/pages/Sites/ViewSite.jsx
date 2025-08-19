import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Row, Col, Spinner } from 'reactstrap'; // Removed Label import
import Content from '@/layout/content/Content';
import Head from '@/layout/head/Head';
import {
  Block,
  BlockHead,
  BlockHeadContent,
  BlockTitle,
  PreviewCard,
  OverlineTitle,
} from '@/components/Component';
import axios from 'axios';
const BASE_URL = import.meta.env.VITE_API_BASE_URL;


const ViewSite = () => {
  const navigate = useNavigate();
  const { siteId } = useParams();
  const [site, setSite] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const token = localStorage.getItem('accessToken');

  // Fetch site details on mount
  useEffect(() => {
    if (!token) {
      setError('No authentication token found. Please log in.');
      navigate('/auth-login');
      return;
    }

    const fetchSite = async () => {
      try {
        // Assuming GET /sites/{site_id} exists for fetching a single site
        const response = await axios.get(`${BASE_URL}/sites/${siteId}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        });
        setSite(response.data);
        setError(null);
      } catch (err) {
        console.error('Error fetching site:', err);
        if (err.response?.status === 401) {
          setError('Unauthorized: Please log in again.');
          localStorage.removeItem('accessToken');
          navigate('/auth-login');
        } else if (err.response?.status === 404) {
          setError('Site not found.');
        } else {
          setError('Failed to load site details. Please try again.');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchSite();
  }, [navigate, token, siteId]);

  if (loading) {
    return (
      <Content>
        <Head title="View Site" />
        <div className="text-center">
          <Spinner color="primary" />
          <p>Loading...</p>
        </div>
      </Content>
    );
  }

  if (!site) {
    return (
      <Content>
        <Head title="View Site" />
        <Block size="lg">
          <BlockHead>
            <BlockHeadContent>
              <BlockTitle tag="h5">View Site</BlockTitle>
            </BlockHeadContent>
          </BlockHead>
          <PreviewCard>
            {error && <div className="alert alert-danger">{error}</div>}
            <p>No site data available.</p>
          </PreviewCard>
        </Block>
      </Content>
    );
  }

  return (
    <Content>
      <Head title="View Site" />
      <Block size="lg">
        <BlockHead>
          <BlockHeadContent>
            <BlockTitle tag="h5">Site Details</BlockTitle>
          </BlockHeadContent>
        </BlockHead>
        <PreviewCard>
          <OverlineTitle tag="span" className="preview-title-lg">
            Site Information
          </OverlineTitle>
          {error && <div className="alert alert-danger">{error}</div>}
          <Row className="gy-4">
            <Col sm="6">
              <div className="form-group">
                <label className="form-label">ID</label>
                <div className="form-control-wrap">
                  <p className="form-control-static">{site.id}</p>
                </div>
              </div>
            </Col>
            <Col sm="6">
              <div className="form-group">
                <label className="form-label">Domain</label>
                <div className="form-control-wrap">
                  <p className="form-control-static">{site.domain}</p>
                </div>
              </div>
            </Col>
            <Col sm="6">
              <div className="form-group">
                <label className="form-label">API Key</label>
                <div className="form-control-wrap">
                  <p className="form-control-static">{site.api_key || 'N/A'}</p>
                </div>
              </div>
            </Col>
            <Col sm="6">
              <div className="form-group">
                <label className="form-label">Verified</label>
                <div className="form-control-wrap">
                  <p className="form-control-static">{site.verified ? 'Yes' : 'No'}</p>
                </div>
              </div>
            </Col>
            <Col sm="6">
              <div className="form-group">
                <label className="form-label">Created At</label>
                <div className="form-control-wrap">
                  <p className="form-control-static">{new Date(site.created_at).toLocaleString()}</p>
                </div>
              </div>
            </Col>
            <Col sm="6">
              <div className="form-group">
                <label className="form-label">Updated At</label>
                <div className="form-control-wrap">
                  <p className="form-control-static">{site.updated_at ? new Date(site.updated_at).toLocaleString() : 'N/A'}</p>
                </div>
              </div>
            </Col>
            <Col sm="12">
              <Button
                color="primary"
                onClick={() => navigate(`/edit-site/${site.id}`)}
                className="me-2"
              >
                Edit Site
              </Button>
              <Button
                color="secondary"
                onClick={() => navigate('/sites/list')} // Updated to match menu
              >
                Back to Site List
              </Button>
            </Col>
          </Row>
        </PreviewCard>
      </Block>
    </Content>
  );
};

export default ViewSite;
