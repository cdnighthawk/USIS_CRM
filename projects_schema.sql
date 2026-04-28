--
-- PostgreSQL database dump
--

-- Dumped from database version 17.5
-- Dumped by pg_dump version 17.5

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: projects; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.projects (
    project_id integer NOT NULL,
    name character varying(255) NOT NULL,
    number character varying(50),
    due_date date,
    location character varying(255),
    client character varying(255),
    status public.project_status DEFAULT 'undecided'::public.project_status,
    business_unit_id integer,
    assigned_user_id integer,
    awarded_contractor_id integer,
    bc_id character varying(24),
    competitors jsonb,
    custom_tags jsonb,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    default_currency character varying(3) DEFAULT 'USD'::character varying,
    source character varying DEFAULT 'BUILDINGCONNECTED'::character varying,
    is_nda_required boolean DEFAULT false,
    project_is_public boolean DEFAULT false,
    outcome jsonb,
    request_type character varying DEFAULT 'PROPOSAL'::character varying,
    workflow_bucket character varying,
    is_parent boolean DEFAULT false,
    parent_id character varying(24),
    group_children jsonb,
    bid jsonb,
    members jsonb,
    job_walk_at timestamp without time zone,
    rfis_due_at timestamp without time zone,
    expected_start_at timestamp without time zone,
    expected_finish_at timestamp without time zone,
    invited_at timestamp without time zone,
    trade_name character varying DEFAULT 'Unknown'::character varying,
    project_size integer,
    project_information text DEFAULT ''::text,
    trade_specific_instructions text,
    architect character varying,
    engineer character varying,
    property_owner character varying,
    property_tenant character varying,
    decline_reasons jsonb,
    additional_info text,
    priority character varying DEFAULT 'UNKNOWN'::character varying,
    market_sector character varying DEFAULT 'NONE'::character varying,
    rom numeric,
    win_probability numeric,
    follow_up_at timestamp without time zone,
    contract_start_at timestamp without time zone,
    contract_duration integer,
    average_crew_size integer,
    estimating_hours integer,
    fee_percentage numeric,
    profit_margin numeric,
    final_value numeric,
    is_archived boolean DEFAULT false,
    owning_office_id character varying(24),
    is_sealed_bidding boolean DEFAULT false,
    client_values jsonb,
    auto_processing_decision character varying(20) DEFAULT 'manual'::character varying,
    auto_processing_rule_id integer,
    processed_at timestamp without time zone,
    external_id character varying(255),
    project_number character varying(100),
    client_company_id integer,
    client_lead_id integer,
    client_office_id character varying(255),
    outcome_state character varying(50) DEFAULT 'UNKNOWN'::character varying,
    outcome_other_reason text,
    outcome_updated_at timestamp with time zone,
    outcome_updated_by character varying(255),
    submission_state character varying(50),
    due_at timestamp with time zone,
    location_country character varying(10),
    location_state character varying(50),
    location_city character varying(100),
    location_street_number character varying(20),
    location_street_name character varying(255),
    location_suite character varying(50),
    location_zip character varying(20),
    location_complete text,
    location_latitude numeric(10,8),
    location_longitude numeric(11,8),
    hex_id character varying(8),
    parent_hex_id character varying(8),
    active_construction boolean DEFAULT false
);


ALTER TABLE public.projects OWNER TO postgres;

--
-- Name: COLUMN projects.active_construction; Type: COMMENT; Schema: public; Owner: postgres
--

COMMENT ON COLUMN public.projects.active_construction IS 'Indicates whether the project is currently in active construction phase';


--
-- Name: projects_project_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.projects_project_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.projects_project_id_seq OWNER TO postgres;

--
-- Name: projects_project_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.projects_project_id_seq OWNED BY public.projects.project_id;


--
-- Name: projects project_id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.projects ALTER COLUMN project_id SET DEFAULT nextval('public.projects_project_id_seq'::regclass);


--
-- Name: projects projects_bc_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_bc_id_key UNIQUE (bc_id);


--
-- Name: projects projects_external_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_external_id_key UNIQUE (external_id);


--
-- Name: projects projects_hex_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_hex_id_key UNIQUE (hex_id);


--
-- Name: projects projects_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_pkey PRIMARY KEY (project_id);


--
-- Name: idx_projects_active_construction; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_projects_active_construction ON public.projects USING btree (active_construction);


--
-- Name: idx_projects_auto_processing; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_projects_auto_processing ON public.projects USING btree (auto_processing_decision);


--
-- Name: idx_projects_bc_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_projects_bc_id ON public.projects USING btree (bc_id);


--
-- Name: idx_projects_source; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_projects_source ON public.projects USING btree (source);


--
-- Name: idx_projects_status; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_projects_status ON public.projects USING btree (status);


--
-- Name: idx_projects_updated_at; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_projects_updated_at ON public.projects USING btree (updated_at);


--
-- Name: projects trigger_track_project_changes; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trigger_track_project_changes AFTER UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.track_project_manual_changes();


--
-- Name: projects fk_parent_hex_id; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT fk_parent_hex_id FOREIGN KEY (parent_hex_id) REFERENCES public.projects(hex_id);


--
-- Name: projects projects_assigned_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_assigned_user_id_fkey FOREIGN KEY (assigned_user_id) REFERENCES public.users(id);


--
-- Name: projects projects_business_unit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_business_unit_id_fkey FOREIGN KEY (business_unit_id) REFERENCES public.business_units(unit_id);


--
-- PostgreSQL database dump complete
--

